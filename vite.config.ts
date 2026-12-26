import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import webStage from "./scripts/postcss-web-stage.mjs";
import playgamaBridge from "@playgama/bridge/vite";
// No app Android os arquivos já vêm dentro do APK: sem service worker, e um sw.js "kill switch"
// remove o cache de versões antigas que o WebView guardou (senão o app continuaria mostrando a anterior).
const KILL_SWITCH = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll())
        client.navigate(client.url);
    })(),
  );
});
`;
/**
 * Portal CrazyGames (docs/planos/crazygames.md): o jogo roda num endereço deles, dentro de uma pasta.
 * Caminhos fixos como "/art/x.webp" apontariam para a raiz do site deles; aqui viram relativos
 * ("./art/x.webp", resolvidos a partir do index.html) só nesse build, sem mexer nas telas. O conteúdo
 * baixado durante o jogo passa por `portalPaths` (src/content/content.ts).
 */
const RELATIVE_PUBLIC = /(["'`])\/(art\/|audio\/|icon-)/g;
const crazyGamesPaths = {
  name: "crazygames-relative-paths",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    if (!/\/src\/.*\.(ts|tsx|json)$/.test(id) || id.includes("/src/tests/"))
      return;
    if (!RELATIVE_PUBLIC.test(code)) return;
    RELATIVE_PUBLIC.lastIndex = 0;
    return { code: code.replace(RELATIVE_PUBLIC, "$1./$2"), map: null };
  },
};

/** Builds de portal (CrazyGames, GameDistribution, GameMonetize): o jogo roda numa subpasta do site deles. */
const PORTAL_MODES = [
  "crazygames",
  "gamedistribution",
  "gamemonetize",
  "playgama",
  "gamepix",
  "y8",
  "playkovo",
  "minijuegos",
];
/**
 * GamePix: o SDK deles é o primeiro script do <head>, antes do jogo (o localStorage que ele
 * sincroniza precisa estar pronto na primeira leitura), com o ciclo de carregamento manual.
 */
const gamepixSdk = {
  name: "gamepix-sdk",
  transformIndexHtml: {
    order: "pre" as const,
    // Regra da GamePix: sem zoom do navegador (user-scalable=no) e o SDK antes de tudo.
    handler: (html: string) => ({
      html: html.replace(
        'content="width=device-width, initial-scale=1.0, viewport-fit=cover"',
        'content="width=device-width, initial-scale=1.0, viewport-fit=cover, user-scalable=no"',
      ),
      tags: [
        {
          tag: "script",
          children: "window.GamePixConfig = { lifecycle: 'manual' };",
          injectTo: "head-prepend" as const,
        },
        {
          tag: "script",
          attrs: {
            src: "https://integration.gamepix.com/sdk/v3/gamepix.sdk.js",
          },
          injectTo: "head-prepend" as const,
        },
      ],
    }),
  },
};
/**
 * Y8: o SDK deles (async, do CDN da Y8) no <head>; o jogo o inicia quando ele avisa `y8sdk.ready`
 * (src/services/y8.ts).
 */
const y8Sdk = {
  name: "y8-sdk",
  transformIndexHtml: {
    order: "pre" as const,
    handler: (html: string) => ({
      html,
      tags: [
        {
          tag: "script",
          attrs: {
            src: "https://cdn.y8.com/minimal-sdk/2-0/y8.min.js",
            async: true,
          },
          injectTo: "head-prepend" as const,
        },
      ],
    }),
  },
};
/**
 * PlayKovo: o SDK deles no <head>, antes dos scripts do jogo (regra da doc), sem async; o jogo o
 * inicia na abertura (src/services/playkovo.ts).
 */
const playkovoSdk = {
  name: "playkovo-sdk",
  transformIndexHtml: {
    order: "pre" as const,
    handler: (html: string) => ({
      html,
      tags: [
        {
          tag: "script",
          attrs: {
            src: "https://playkovo.com/sdk/playkovo-sdk.js",
            "data-playkovo-sdk": "v1",
          },
          injectTo: "head-prepend" as const,
        },
      ],
    }),
  },
};
/**
 * Minijuegos/Miniplay: a API "LeChuck" no <head>, SEM async (regra da doc: ela usa document.write
 * para trazer a ponte entre o jogo e o site) e com o id que ela procura. O jogo a usa em
 * src/services/minijuegos.ts.
 */
const minijuegosSdk = {
  name: "minijuegos-sdk",
  transformIndexHtml: {
    order: "pre" as const,
    handler: (html: string) => ({
      html,
      tags: [
        {
          tag: "script",
          attrs: {
            id: "LeChuckAPIjs",
            src: "https://ssl.minijuegosgratis.com/lechuck/js/latest.js",
          },
          injectTo: "head-prepend" as const,
        },
      ],
    }),
  },
};
/** Playgama: o arquivo de configuração do Bridge vai ao lado do index.html (exigência deles). */
const playgamaConfig = {
  name: "playgama-bridge-config",
  generateBundle(this: { emitFile(f: object): void }) {
    this.emitFile({
      type: "asset",
      fileName: "playgama-bridge-config.json",
      source: JSON.stringify(
        {
          advertisement: {
            interstitial: { placements: [{ id: "match_start" }] },
          },
        },
        null,
        2,
      ),
    });
  },
};

/**
 * Playgama (`VITE_LAZY_PT=1`): o catálogo principal (src/data/catalog.ts) começa vazio e as fases em
 * português vêm de src/data/pt, baixadas só por quem joga em português. Os mesmos arquivos lidos por
 * src/data/pt não são trocados.
 */
const LAZY_PT_FILES = [
  "./levels.json",
  "./level-variants.json",
  "./casual.json",
];
const EMPTY_PT: Record<string, string> = {
  "./levels.json": "[]",
  "./level-variants.json": "{}",
  "./casual.json": '{ "themes": [] }',
};
const lazyPortuguese = {
  name: "lazy-portuguese-catalog",
  enforce: "pre" as const,
  resolveId(source: string, importer?: string) {
    if (
      LAZY_PT_FILES.includes(source) &&
      importer?.replace(/\\/g, "/").endsWith("/src/data/catalog.ts")
    )
      return `\0lazy-pt:${source}`;
    return null;
  },
  load(id: string) {
    return id.startsWith("\0lazy-pt:") ? EMPTY_PT[id.slice(9)] : null;
  },
};

export default defineConfig(({ mode }) => ({
  // Portais: tudo relativo à pasta do index.html (o portal serve o jogo numa subpasta).
  base: PORTAL_MODES.includes(mode) ? "./" : "/",
  // Web deitada: palco 800×450 ampliado por igual (scripts/postcss-web-stage.mjs, src/web/stage.ts).
  css: { postcss: { plugins: [webStage()] } },
  // Navegador antigo: a mesma lista do lint (.oxlintrc.json), para o JavaScript e o CSS. Sem ela o
  // build troca `(max-width: 600px)` por `(width <= 600px)`, que Chrome até 103 e Safari até 16.3
  // ignoram, e a tela desmonta. O CI confere o pacote pronto (`npm run check:browsers`).
  build: {
    target: ["chrome90", "edge90", "firefox90", "safari14.1", "ios14.5"],
  },
  // Playgama é portal fechado (sem servidor): o SDK do Firebase vira um módulo que só recusa
  // (src/services/firebaseOff.ts), e ~280 KB saem da abertura.
  resolve:
    mode === "playgama"
      ? {
          alias: [
            {
              find: /^firebase\/.+$/,
              replacement: fileURLToPath(
                new URL("./src/services/firebaseOff.ts", import.meta.url),
              ),
            },
          ],
        }
      : undefined,
  plugins: [
    PORTAL_MODES.includes(mode) && crazyGamesPaths,
    // Playgama: o SDK vai dentro do pacote e é o primeiro script do <head> (nada externo).
    mode === "playgama" && playgamaBridge({ mode: "local" }),
    mode === "playgama" && playgamaConfig,
    mode === "gamepix" && gamepixSdk,
    mode === "y8" && y8Sdk,
    mode === "playkovo" && playkovoSdk,
    mode === "minijuegos" && minijuegosSdk,
    mode === "playgama" && lazyPortuguese,
    mode === "capacitor" && {
      name: "android-kill-switch-sw",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: KILL_SWITCH,
        });
      },
    },
    // Desenvolvimento: serve os dicionários do Construtor gerados em content/hosting/dict
    // (scripts/build-builder-dict.mjs), como o Hosting faz em produção.
    {
      name: "builder-dict-dev",
      apply: "serve" as const,
      configureServer(server: {
        middlewares: {
          use: (
            path: string,
            fn: (
              req: { url?: string },
              res: {
                statusCode: number;
                setHeader: (k: string, v: string) => void;
                end: (b?: Buffer | string) => void;
              },
              next: () => void,
            ) => void,
          ) => void;
        };
      }) {
        server.middlewares.use("/dict/", async (req, res, next) => {
          const { readFile } = await import("node:fs/promises");
          const name = (req.url ?? "").split("?")[0].replace(/^\/+/, "");
          if (!/^(pt|es|en|fr)\/[\w.-]+$/.test(name)) return next();
          try {
            const body = await readFile(`content/hosting/dict/${name}`);
            res.setHeader(
              "Content-Type",
              name.endsWith(".json")
                ? "application/json"
                : "application/octet-stream",
            );
            res.setHeader("Content-Length", String(body.length));
            res.end(body);
          } catch {
            res.statusCode = 404;
            res.end();
          }
        });
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      // Sem service worker no app (arquivos no APK) nem no portal CrazyGames (iframe deles).
      disable: mode === "capacitor" || PORTAL_MODES.includes(mode),
      registerType: "autoUpdate",
      manifest: {
        name: "WordQuest — A Jornada das Palavras",
        short_name: "WordQuest",
        theme_color: "#3689f5",
        background_color: "#e6f3fe",
        display: "standalone",
        orientation: "any",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2}"],
        // SDK do PostHog: só quem tem a coleta liberada baixa (sob demanda), não todo visitante.
        globIgnores: ["**/posthogSdk-*.js"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // /__/auth/* é o login do Google pelo proxy do Firebase (deploy/caddy/jogo.caddy): o
        // service worker não pode responder com o index.html no lugar dele.
        navigateFallbackDenylist: [/^\/__\//],
      },
    }),
  ],
  // Versão do pacote web: "builtin" no que vai dentro do APK; a publicação ao vivo
  // (scripts/publish-app.mjs) gera cada pacote com BUNDLE_VERSION próprio.
  define: {
    __BUNDLE_VERSION__: JSON.stringify(process.env.BUNDLE_VERSION ?? "builtin"),
    // Quando este build foi gerado (AAAAMMDD-HHMM, UTC): um pacote ao vivo só entra se for mais novo.
    __BUILD_STAMP__: JSON.stringify(
      process.env.BUILD_STAMP ??
        new Date()
          .toISOString()
          .replace(/[-:]/g, "")
          .replace("T", "-")
          .slice(0, 13),
    ),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/tests/setup.ts"],
    // e2e/ é do Playwright (npm run test:e2e).
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));
