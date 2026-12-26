import { bundledCatalog, setCatalog } from "../data/catalog";
import { isPortal } from "../services/platform";
import { bundledCast, MOODS, setCast } from "../game/opponents";
import { currentMode } from "../services/appCheckMode";
import { firebaseConfig } from "../services/firebaseConfig";
import { contentStore, type Player } from "../services/repository";
import { reportError, track } from "../services/telemetry";
import { type Lang, contentLang } from "../i18n";
import { prefetchAssets } from "./assets";
import { setBookCatalog } from "../game/bookCatalog";
import type { BookCatalog } from "../game/book";
import {
  joinContent,
  partFile,
  partHash,
  partsDir,
  splitContent,
  type ContentManifest,
  type ContentPart,
} from "./parts";
import {
  CONTENT_HOSTS,
  CONTENT_SCHEMA,
  validateContent,
  type GameContent,
} from "./validate";

/**
 * Conteúdo do jogo: o que vem no app e o publicado no servidor. O app baixa do Firebase Hosting,
 * em partes comprimidas, só as que mudaram (ver ./parts). O Realtime Database (`content/version` e
 * `content/data`, este como texto JSON) continua publicado para os apps antigos e fica de reserva.
 *
 * - Na abertura, antes da primeira tela, o app põe em uso o último conteúdo baixado (se for válido
 *   e mais novo que o do app). Fases e rivais não mudam no meio de uma sessão.
 * - Depois, em segundo plano, confere se há versão nova; se houver, baixa, valida, guarda e já
 *   adianta as imagens. Ela entra em uso na próxima abertura.
 */
export const BUNDLED_CONTENT: GameContent = {
  schema: CONTENT_SCHEMA,
  /** O conteúdo do app vale como versão 0: qualquer publicação no servidor é mais nova. */
  version: 0,
  catalog: bundledCatalog,
  cast: bundledCast,
};
/**
 * Build com o português fora do pacote principal (`VITE_LAZY_PT=1`, Playgama): as fases em
 * português vêm de src/data/pt, baixadas só por quem joga em português.
 */
const LAZY_PT = import.meta.env.VITE_LAZY_PT === "1";
/**
 * Conteúdo que vem no app para cada idioma. O português é o de sempre (dentro do pacote principal); o
 * inglês (src/data/en) e o espanhol (src/data/es) só são baixados por quem joga no idioma.
 */
async function bundledFor(l: Lang): Promise<GameContent> {
  if (l === "pt")
    return LAZY_PT
      ? { ...BUNDLED_CONTENT, catalog: (await import("../data/pt")).catalog }
      : BUNDLED_CONTENT;
  const own =
    l === "es"
      ? await import("../data/es")
      : l === "fr"
        ? await import("../data/fr")
        : await import("../data/en");
  return { ...BUNDLED_CONTENT, catalog: own.catalog, cast: own.cast };
}
/** O conteúdo do app no idioma em uso (o português até `startContent` rodar). */
let bundled: GameContent = BUNDLED_CONTENT;
let active: GameContent = BUNDLED_CONTENT;
/** Versão em uso (0 = a do app). */
export const contentVersion = () => active.version;
/** Flags publicadas com o conteúdo em uso (vazio no conteúdo do app). */
export const contentFlags = (): NonNullable<GameContent["flags"]> =>
  active.flags ?? {};

/**
 * Onde o conteúdo de cada idioma é publicado: o português no `content` de sempre (os apps antigos
 * continuam lendo de lá) e cada idioma novo no seu (`content-en`).
 */
export const contentPath = (l: Lang) =>
  l === "pt" ? "content" : `content-${l}`;
const contentUrl = () =>
  `${firebaseConfig.databaseURL}/${contentPath(contentLang())}`;

/**
 * Portal CrazyGames: o jogo roda numa subpasta do site deles, e os caminhos "/art/..." do conteúdo
 * apontariam para a raiz do site. Lá eles viram relativos ao index.html ("./art/...").
 */
export function portalPaths<T>(content: T): T {
  if (!isPortal()) return content;
  return JSON.parse(
    JSON.stringify(content).replace(/"\/(art|audio)\//g, '"./$1/'),
  ) as T;
}

function apply(input: GameContent) {
  const content = portalPaths(input);
  setCatalog(content.catalog);
  setCast(content.cast);
  // Catálogo do livro publicado junto com as fases: palavra nova e fase nova chegam juntas.
  if (content.book?.lang === contentLang())
    setBookCatalog(content.book.lang, content.book as BookCatalog);
  active = content;
}

/**
 * Build de teste com `VITE_ONLY_BUNDLED_CONTENT=1`: joga só com o conteúdo que veio no app, sem o
 * guardado nem o do servidor (para testar fases novas antes de publicá-las).
 */
const ONLY_BUNDLED = import.meta.env.VITE_ONLY_BUNDLED_CONTENT === "1";

/** Abertura do app: usa o conteúdo guardado, se houver um válido e mais novo que o do app. */
export async function startContent() {
  const l = contentLang();
  bundled = await bundledFor(l);
  apply(bundled);
  if (ONLY_BUNDLED) return;
  try {
    const cached = (await contentStore.load(l)) as GameContent | undefined;
    if (
      cached &&
      cached.version > bundled.version &&
      validateContent(cached).length === 0
    )
      apply(cached);
  } catch {
    /* Sem cache legível: segue com o conteúdo do app. */
  }
}

/** Imagens do servidor citadas pelo conteúdo (mapas, temas e os seis rostos de cada rival). */
export function contentImages(content: GameContent) {
  return [
    ...content.catalog.worlds.map((w) => w.art),
    ...content.catalog.casual.flatMap((t) => (t.art ? [t.art] : [])),
    ...content.cast.opponents.flatMap((o) =>
      o.art ? MOODS.map((m) => `${o.art}-${m}.webp`) : [],
    ),
  ].filter((u) => u.startsWith("https://"));
}

/**
 * Imagens que o jogador vai ver logo: o mapa e os rivais do mundo da próxima fase e do seguinte,
 * e as ilustrações dos temas. O resto é baixado quando aparecer.
 */
export function upcomingImages(content: GameContent, player: Player) {
  const { levels, worlds, casual } = content.catalog;
  const next = levels.find((l) => !player.stars[l.id]) ?? levels.at(-1);
  const at = Math.max(
    0,
    worlds.findIndex((w) => w.id === next?.world),
  );
  const near = new Set(worlds.slice(at, at + 2).map((w) => w.id));
  const rivals = new Set(
    levels
      .filter((l) => near.has(l.world))
      .map((l) => content.cast.byLevel[String(l.number)]),
  );
  return [
    ...worlds.filter((w) => near.has(w.id)).map((w) => w.art),
    ...casual.flatMap((t) => (t.art ? [t.art] : [])),
    ...content.cast.opponents
      .filter((o) => o.art && rivals.has(o.id))
      .flatMap((o) => MOODS.map((m) => `${o.art}-${m}.webp`)),
  ].filter((u) => u.startsWith("https://"));
}

/**
 * Cabeçalho do App Check para o banco aceitar o pedido quando o bloqueio estiver ligado. Sem
 * verificação neste lugar (localhost, testes), o SDK do Firebase nem é baixado.
 */
async function appCheckHeaders(): Promise<Record<string, string>> {
  if (currentMode() === "off") return {};
  try {
    const [{ firebaseApp }, { appCheckToken }] = await Promise.all([
      import("../services/firebaseApp"),
      import("../services/appCheck"),
    ]);
    const token = await appCheckToken(firebaseApp());
    return token ? { "X-Firebase-AppCheck": token } : {};
  } catch {
    return {};
  }
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: await appCheckHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Endereço das partes do conteúdo no Hosting (comprimidas por ele). */
const partsUrl = (l: Lang, file: string) =>
  `${CONTENT_HOSTS[0]}${partsDir(l)}/${file}`;

/**
 * Versão recusada pela validação deste aparelho (app antigo demais para ela): não baixa de novo a
 * cada abertura, só quando sair outra versão.
 */
const rejectedKey = (l: Lang) => `content-rejected-${l}`;
const rejected = (l: Lang) => {
  try {
    return Number(localStorage.getItem(rejectedKey(l)) ?? 0);
  } catch {
    return 0;
  }
};
const reject = (l: Lang, version: number) => {
  try {
    localStorage.setItem(rejectedKey(l), String(version));
  } catch {
    /* Sem armazenamento: tenta de novo na próxima abertura. */
  }
};

/** Índice publicado no Hosting, ou undefined (sem rede ou ainda não publicado lá). */
async function fetchManifest(l: Lang) {
  const res = await fetch(partsUrl(l, "manifest.json"), { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const manifest = (await res.json()) as ContentManifest;
  if (typeof manifest?.version !== "number" || !Array.isArray(manifest.parts))
    throw new Error("Índice do conteúdo inválido");
  return manifest;
}

/**
 * Monta a versão do índice com as partes que o aparelho já tem (as de `base`, se a impressão digital
 * bate) e baixa só as outras. Devolve o conteúdo e quantas partes vieram do servidor.
 */
async function fromParts(
  l: Lang,
  manifest: ContentManifest,
  base: GameContent,
) {
  const local = new Map(splitContent(base));
  let fetched = 0;
  const parts = await Promise.all(
    manifest.parts.map(async ([id, hash]): Promise<ContentPart> => {
      if (local.has(id) && (await partHash(local.get(id))) === hash)
        return [id, local.get(id)];
      fetched++;
      const res = await fetch(partsUrl(l, partFile(id, hash)));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return [id, await res.json()];
    }),
  );
  return {
    content: joinContent(manifest.schema, manifest.version, parts),
    fetched,
  };
}

/** Conteúdo inteiro pelo caminho antigo (Realtime Database), quando o Hosting não responde. */
async function fromDatabase(): Promise<{
  latest: unknown;
  load?: () => Promise<GameContent>;
}> {
  const latest = await getJson(`${contentUrl()}/version.json`);
  return {
    latest,
    load: async () =>
      JSON.parse(String(await getJson(`${contentUrl()}/data.json`))),
  };
}

export type RefreshResult = "current" | "stored" | "invalid" | "offline";
/**
 * Confere o servidor e guarda uma versão nova (para a próxima abertura). Também adianta as
 * imagens que o jogador vai ver logo, da versão nova ou, sem novidade, da que está em uso.
 */
export async function refreshContent(player: Player): Promise<RefreshResult> {
  if (ONLY_BUNDLED) return "current";
  const l = contentLang();
  let manifest: ContentManifest | undefined;
  let legacy: Awaited<ReturnType<typeof fromDatabase>> | undefined;
  try {
    manifest = await fetchManifest(l);
  } catch {
    try {
      legacy = await fromDatabase();
    } catch {
      return "offline";
    }
  }
  const latest = manifest ? manifest.version : legacy?.latest;
  const cached = (await contentStore.load(l).catch(() => undefined)) as
    GameContent | undefined;
  const have = Math.max(active.version, cached?.version ?? 0);
  if (typeof latest !== "number" || latest <= have || latest === rejected(l)) {
    void prefetchAssets(upcomingImages(cached ?? active, player));
    return "current";
  }
  let content: GameContent;
  let fetched: number | undefined;
  try {
    if (manifest) {
      // Base: o conteúdo mais novo que o aparelho tem (o guardado, se válido, ou o em uso).
      const base =
        cached &&
        cached.version > active.version &&
        validateContent(cached).length === 0
          ? cached
          : active;
      ({ content, fetched } = await fromParts(l, manifest, base));
    } else content = await legacy!.load!();
  } catch {
    return "offline";
  }
  const errors = validateContent(content);
  if (errors.length || content.version !== latest) {
    reject(l, latest);
    reportError(
      new Error(
        `Conteúdo ${latest} recusado: ${errors.slice(0, 5).join("; ") || "versão diferente"}`,
      ),
    );
    return "invalid";
  }
  await contentStore.save(content, l);
  track("content_downloaded", {
    version: content.version,
    via: manifest ? "partes" : "banco",
    ...(manifest ? { parts: fetched, parts_total: manifest.parts.length } : {}),
  });
  // Imagens que nenhuma das versões cita (a em uso, a nova e a guardada do outro idioma) não servem mais.
  const others = await Promise.all(
    (["pt", "en"] as const)
      .filter((o) => o !== l)
      .map((o) => contentStore.load(o).catch(() => undefined)),
  );
  void contentStore
    .pruneAssets(
      new Set([
        ...contentImages(active),
        ...contentImages(content),
        ...others.flatMap((o) => (o ? contentImages(o as GameContent) : [])),
      ]),
    )
    .catch(() => {});
  void prefetchAssets(upcomingImages(content, player));
  return "stored";
}

/** Só para testes: volta ao conteúdo do app. */
export function resetContent() {
  bundled = BUNDLED_CONTENT;
  apply(BUNDLED_CONTENT);
}
