import {
  expect,
  test as base,
  type BrowserContext,
  type Frame,
  type Page,
} from "@playwright/test";
import type { Tamanho } from "./tamanhos";

export type Alvo = "web" | "playgama" | "gamepix" | "crazygames";
export type Progresso = Record<string, unknown>;

const PORTA = Number(process.env.PORTA_RESPONSIVO ?? 4180);
const PORTAL = `http://localhost:${PORTA}`;
const SITE = `http://127.0.0.1:${PORTA + 2}`;

/** Dia fixo, longe do Natal e de fim de mês: recompensas, diário e liga ficam sempre iguais. */
const AGORA = Date.UTC(2026, 10, 11, 15, 0, 0);

/** Quem já joga: tutorial visto, mundo 1 (5 fases) vencido, nada a receber hoje. */
export const VETERANO: Progresso = {
  name: "Teste",
  coins: 480,
  stars: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`vila-${n}`, 3])),
  wordsFound: {},
  tutorialDone: true,
  tourDone: true,
  jokerTourDone: true,
  tipsSeen: ["mult", "palavra", "duelo", "trocar", "dica", "passar"],
  // Sem sugestão automática no meio de um teste (ela entra por tempo parado).
  assistAuto: false,
  assistNoticeSeen: true,
  // Recompensa do dia já recebida e convites já vistos: nenhuma janela abre sozinha.
  loginReward: { last: "2026-11-11", day: 1 },
  firstDay: "2026-11-11",
  plusOpenShown: true,
  seasonGifts: ["natal-2026"],
  music: false,
  sound: false,
  soundChosen: true,
};

/** SDKs dos portais: só o que o jogo chama. O verdadeiro mostraria anúncios e mudaria sozinho. */
const SDK_GAMEPIX = `window.GamePix = {
  lang: () => "pt",
  lifecycle: { loading() {}, loaded: () => Promise.resolve(), gameStart() {} },
  events: { on() {} },
  ads: { interstitial: () => Promise.resolve({}) },
};`;
const SDK_CRAZYGAMES = `window.CrazyGames = { SDK: {
  init: () => Promise.resolve(),
  game: { gameplayStart() {}, gameplayStop() {}, loadingStart() {}, loadingStop() {} },
} };`;

/** Roda dentro do jogo antes de qualquer script: data fixa, sorteio fixo e progresso de teste. */
function preparar({
  agora,
  progresso,
}: {
  agora: number;
  progresso: Progresso | null;
}) {
  if (location.hostname !== "127.0.0.1") return;
  // O relógio anda normalmente (as esperas do jogo dependem dele), só começa sempre no mesmo dia.
  const Real = Date;
  const salto = agora - Real.now();
  const Falso = function (this: unknown, ...args: unknown[]) {
    if (!new.target) return new Real(Real.now() + salto).toString();
    return args.length
      ? Reflect.construct(Real, args, new.target)
      : Reflect.construct(Real, [Real.now() + salto], new.target);
  } as unknown as DateConstructor;
  Object.setPrototypeOf(Falso, Real);
  Object.defineProperty(Falso, "prototype", { value: Real.prototype });
  Falso.now = () => Real.now() + salto;
  window.Date = Falso;

  let semente = 20261222;
  Math.random = () => {
    semente = (semente + 0x6d2b79f5) | 0;
    let x = Math.imul(semente ^ (semente >>> 15), 1 | semente);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };

  if (!progresso) return;
  // Cada pacote guarda o progresso num lugar: Playgama ("player") e GamePix ("wordquest.player") no
  // localStorage; site e CrazyGames no IndexedDB. Só grava se ainda não houver (recarregar mantém).
  const texto = JSON.stringify(progresso);
  for (const chave of ["player", "wordquest.player"])
    if (!localStorage.getItem(chave)) localStorage.setItem(chave, texto);
  // Mesmas tabelas da versão 4 de src/services/repository.ts (o Dexie multiplica a versão por 10).
  // O jogo abre o banco depois deste pedido, então sempre encontra o progresso gravado.
  const abrir = indexedDB.open("wordquest", 40);
  abrir.onupgradeneeded = (e) => {
    if (e.oldVersion) return;
    const db = abrir.result;
    const players = db.createObjectStore("players", { keyPath: "id" });
    db.createObjectStore("content", { keyPath: "id" });
    db.createObjectStore("assets", { keyPath: "url" });
    db.createObjectStore("dictionaries", { keyPath: "version" }).createIndex(
      "lang",
      "lang",
    );
    const backups = db.createObjectStore("backups", {
      keyPath: "id",
      autoIncrement: true,
    });
    backups.createIndex("uid", "uid");
    backups.createIndex("at", "at");
    players.put({ id: "local", data: progresso });
  };
  abrir.onsuccess = () => abrir.result.close();
}

/** Pedido que o jogo fez ao PostHog (respondido aqui, nunca enviado). */
export interface PedidoPostHog {
  url: string;
  corpo: Buffer | null;
}

/** O jogo aberto: no site é a própria página; no portal, o iframe dentro dela. */
export class Jogo {
  readonly erros: string[] = [];
  /** Pedidos ao PostHog (só existem nos pacotes gerados com o PostHog ligado; ver e2e posthog). */
  posthog: PedidoPostHog[] = [];
  private constructor(
    readonly alvo: Alvo,
    readonly page: Page,
    readonly context: BrowserContext,
    public tamanho: Tamanho,
  ) {
    page.on("pageerror", (e) => this.erros.push(e.stack ?? e.message));
  }

  static async abrir(
    novoContexto: (o: object) => Promise<BrowserContext>,
    alvo: Alvo,
    tamanho: Tamanho,
    progresso: Progresso | null = VETERANO,
  ) {
    const toque = tamanho.entrada === "toque";
    const cheio = alvo === "web" || toque;
    const context = await novoContexto({
      viewport: cheio
        ? { width: tamanho.w, height: tamanho.h }
        : { width: tamanho.w + 32, height: tamanho.h + 100 },
      isMobile: toque,
      hasTouch: toque,
      deviceScaleFactor: 1,
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      reducedMotion: "reduce",
      colorScheme: "light",
      // O service worker do site responderia no lugar das rotas abaixo.
      serviceWorkers: "block",
      // Teste do PostHog: o SDK descarta, em silêncio, eventos de navegador "HeadlessChrome"
      // (filtro de robôs). Só nesse teste o navegador se apresenta como um Chrome comum.
      ...(process.env.POSTHOG_E2E === "1"
        ? {
            userAgent: toque
              ? "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
              : "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
          }
        : {}),
    });
    // Nada sai da máquina: conteúdo publicado, anúncios e medição mudariam a tela de um dia para o outro.
    const posthog: PedidoPostHog[] = [];
    await context.route(
      (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
      (route) => {
        const { hostname } = new URL(route.request().url());
        // PostHog: guarda o pedido para o teste e responde como o servidor, sem rede.
        if (hostname.endsWith(".posthog.com")) {
          posthog.push({
            url: route.request().url(),
            corpo: route.request().postDataBuffer(),
          });
          return route.fulfill({
            contentType: "application/json",
            body: JSON.stringify({ status: 1 }),
          });
        }
        const sdk =
          hostname === "integration.gamepix.com"
            ? SDK_GAMEPIX
            : hostname === "sdk.crazygames.com"
              ? SDK_CRAZYGAMES
              : undefined;
        return sdk
          ? route.fulfill({ contentType: "text/javascript", body: sdk })
          : route.abort();
      },
    );
    await context.addInitScript(preparar, { agora: AGORA, progresso });
    // Teste do PostHog: sem as marcas de automação que o SDK usa para descartar robôs.
    if (process.env.POSTHOG_E2E === "1")
      await context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "webdriver", {
          get: () => false,
        });
        Object.defineProperty(Navigator.prototype, "userAgentData", {
          get: () => undefined,
        });
      });
    const page = await context.newPage();
    const jogo = new Jogo(alvo, page, context, tamanho);
    jogo.posthog = posthog;
    await page.goto(
      alvo === "web"
        ? `${SITE}/`
        : `${PORTAL}/?portal=${alvo}&w=${tamanho.w}&h=${tamanho.h}&cheio=${cheio ? 1 : 0}`,
    );
    await expect(jogo.raiz.locator("#root > *").first()).toBeAttached();
    // Playgama: a tela de carregamento do Bridge cobre o jogo até ele avisar que está pronto.
    await expect(jogo.$("#loading-overlay")).toHaveCount(0);
    return jogo;
  }

  /** Onde procurar os elementos do jogo. */
  get raiz() {
    return this.alvo === "web"
      ? this.page.locator(":root")
      : this.page.frameLocator("#jogo").locator(":root");
  }
  $(seletor: string) {
    return this.alvo === "web"
      ? this.page.locator(seletor)
      : this.page.frameLocator("#jogo").locator(seletor);
  }
  get frame(): Frame {
    const f =
      this.alvo === "web" ? this.page.mainFrame() : this.page.frame("jogo");
    if (!f) throw new Error("o iframe do jogo não abriu");
    return f;
  }

  /** Muda o tamanho do jogo no meio do uso: o iframe no portal, a janela no site e no celular. */
  async redimensionar(w: number, h: number) {
    if (this.alvo === "web")
      await this.page.setViewportSize({ width: w, height: h });
    else {
      const folga = this.tamanho.entrada === "toque" ? [0, 0] : [32, 100];
      await this.page.setViewportSize({
        width: w + folga[0],
        height: h + folga[1],
      });
      await this.page.evaluate(
        ([w, h]) =>
          (
            window as unknown as {
              redimensionar(w: number, h: number): void;
            }
          ).redimensionar(w, h),
        [w, h],
      );
    }
    this.tamanho = { ...this.tamanho, w, h };
    await expect
      .poll(() => this.frame.evaluate(() => [innerWidth, innerHeight]))
      .toEqual([w, h]);
    await this.assentar();
  }

  /** Espera fontes, imagens visíveis e o layout pararem (nada de esperar um tempo fixo). */
  async assentar() {
    await this.frame.evaluate(async () => {
      await document.fonts.ready;
      const foto = () =>
        [...document.querySelectorAll("body *")]
          .slice(0, 1500)
          .map((e) => {
            const r = e.getBoundingClientRect();
            return `${r.x.toFixed(1)},${r.y.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)}`;
          })
          .join("|");
      const quadro = () =>
        new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 60)));
      let antes = "";
      let iguais = 0;
      for (let i = 0; i < 80 && iguais < 4; i++) {
        await quadro();
        const agora = foto();
        const carregando = [...document.images].some(
          (img) =>
            !img.complete &&
            img.getBoundingClientRect().width > 0 &&
            img.loading !== "lazy",
        );
        iguais = agora === antes && !carregando ? iguais + 1 : 0;
        antes = agora;
      }
    });
  }
}

export const test = base.extend<{
  abrir: (
    alvo: Alvo,
    tamanho: Tamanho,
    progresso?: Progresso | null,
  ) => Promise<Jogo>;
}>({
  // `browser.newContext` pelo fixture: traces, vídeos e capturas de falha continuam automáticos.
  abrir: async ({ browser }, entregar) => {
    const abertos: Jogo[] = [];
    await entregar(async (alvo, tamanho, progresso) => {
      const jogo = await Jogo.abrir(
        (o) => browser.newContext(o),
        alvo,
        tamanho,
        progresso,
      );
      abertos.push(jogo);
      return jogo;
    });
    const erros = abertos.flatMap((j) => j.erros);
    for (const j of abertos) await j.context.close();
    expect(erros, "erros de JavaScript durante o teste").toEqual([]);
  },
});
export { expect };
