/**
 * Dicionário do Construtor de Palavras no aparelho.
 *
 * - Fica no Hosting em /dict/<idioma>/<versão>.dawg, com /dict/<idioma>/manifest.json dizendo a
 *   versão atual, o sha256 e o tamanho. Cada versão é imutável.
 * - A 1ª partida baixa (com progresso), confere o sha256 e guarda no IndexedDB por versão. Depois
 *   funciona sem internet.
 * - Versão nova só vale para partidas novas: uma partida guarda a versão com que começou e continua
 *   com ela (a antiga só é apagada quando nenhuma partida em andamento a usa).
 */
import { DawgValidator } from "../game/builder/dictionary";
import type { BuilderLang } from "../game/builder/types";
import { dictionaryStore } from "./repository";

/** Onde ficam os dicionários: o Hosting do projeto (no desenvolvimento, o próprio servidor do Vite). */
// No APK de teste (VITE_BUILDER_TEST=1) os dicionários vão dentro do app, em /dict.
// Na Playgama, na GamePix, na Y8 e no PlayKovo também vão dentro do pacote (nada de fora), ao lado do index.html: "./dict".
export const DICT_HOST =
  import.meta.env.DEV || import.meta.env.VITE_BUILDER_TEST === "1"
    ? ""
    : import.meta.env.VITE_PLATFORM === "playgama" ||
        import.meta.env.VITE_PLATFORM === "gamepix" ||
        import.meta.env.VITE_PLATFORM === "y8" ||
        import.meta.env.VITE_PLATFORM === "playkovo"
      ? "."
      : "https://wordquest-online.web.app";

export interface DictManifest {
  lang: BuilderLang;
  version: string;
  sha256: string;
  bytes: number;
  words: number;
  url: string;
}

export class DictionaryError extends Error {
  kind: "offline" | "integrity" | "http" | "missing";
  constructor(kind: DictionaryError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

const loaded = new Map<string, DawgValidator>();

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function sha256(data: ArrayBuffer): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", data));
}

/** Confere o arquivo: sha256 igual ao do manifest, ou (sem manifest) o começo dele na versão. */
export async function verify(
  data: ArrayBuffer,
  version: string,
  expected?: string,
) {
  const sum = await sha256(data);
  const ok = expected
    ? sum === expected
    : version.endsWith(`-${sum.slice(0, 12)}`);
  if (!ok)
    throw new DictionaryError(
      "integrity",
      `dicionário corrompido (${version})`,
    );
  if (data.byteLength % 4)
    throw new DictionaryError("integrity", "tamanho inválido");
  return sum;
}

async function fetchManifest(
  lang: BuilderLang,
  fetcher: typeof fetch,
): Promise<DictManifest> {
  let res: Response;
  try {
    res = await fetcher(`${DICT_HOST}/dict/${lang}/manifest.json`, {
      cache: "no-store",
    });
  } catch {
    throw new DictionaryError("offline", "sem conexão");
  }
  if (!res.ok) throw new DictionaryError("http", `manifest ${res.status}`);
  return (await res.json()) as DictManifest;
}

/** Baixa com progresso (0..1). */
async function download(
  url: string,
  bytes: number | undefined,
  onProgress: (p: number) => void,
  fetcher: typeof fetch,
): Promise<ArrayBuffer> {
  let res: Response;
  try {
    res = await fetcher(url);
  } catch {
    throw new DictionaryError("offline", "sem conexão");
  }
  if (!res.ok) throw new DictionaryError("http", `dicionário ${res.status}`);
  const total = bytes ?? Number(res.headers.get("content-length") ?? 0);
  if (!res.body || !total) {
    const buf = await res.arrayBuffer();
    onProgress(1);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(0.99, got / total));
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  onProgress(1);
  return out.buffer;
}

const toValidator = (data: ArrayBuffer, version: string) => {
  const v = new DawgValidator(new Uint32Array(data), version);
  loaded.set(version, v);
  return v;
};

export interface LoadOptions {
  /** Versão fixa (partida em andamento). Sem ela, a mais nova do servidor (ou a guardada, sem internet). */
  version?: string;
  onProgress?: (p: number) => void;
  /** Versões que não podem ser apagadas (partidas em andamento). */
  keep?: Iterable<string>;
  fetcher?: typeof fetch;
}

/** Dicionário pronto para validar. Lança DictionaryError (offline, integridade, http, sem versão). */
export async function loadDictionary(
  lang: BuilderLang,
  opts: LoadOptions = {},
): Promise<DawgValidator> {
  const fetcher = opts.fetcher ?? fetch.bind(globalThis);
  const progress = opts.onProgress ?? (() => {});
  if (opts.version) {
    const mem = loaded.get(opts.version);
    if (mem) return mem;
    const stored = await dictionaryStore
      .get(opts.version)
      .catch(() => undefined);
    if (stored) {
      progress(1);
      return toValidator(stored.data, stored.version);
    }
    const data = await download(
      `${DICT_HOST}/dict/${lang}/${opts.version}.dawg`,
      undefined,
      progress,
      fetcher,
    );
    const sum = await verify(data, opts.version);
    await dictionaryStore.put({
      version: opts.version,
      lang,
      sha256: sum,
      data,
      savedAt: Date.now(),
    });
    return toValidator(data, opts.version);
  }
  let manifest: DictManifest | null = null;
  try {
    manifest = await fetchManifest(lang, fetcher);
  } catch (e) {
    // sem internet: usa a última guardada
    const newest = await dictionaryStore.newest(lang).catch(() => undefined);
    if (newest) {
      progress(1);
      return (
        loaded.get(newest.version) ?? toValidator(newest.data, newest.version)
      );
    }
    throw e;
  }
  const mem = loaded.get(manifest.version);
  if (mem) return mem;
  const stored = await dictionaryStore
    .get(manifest.version)
    .catch(() => undefined);
  if (stored && stored.sha256 === manifest.sha256) {
    progress(1);
    return toValidator(stored.data, stored.version);
  }
  const data = await download(
    `${DICT_HOST}${manifest.url}`,
    manifest.bytes,
    progress,
    fetcher,
  );
  await verify(data, manifest.version, manifest.sha256);
  await dictionaryStore.put({
    version: manifest.version,
    lang,
    sha256: manifest.sha256,
    data,
    savedAt: Date.now(),
  });
  // versão nova guardada: apaga as antigas que nenhuma partida em andamento usa
  await dictionaryStore
    .prune(lang, new Set([manifest.version, ...(opts.keep ?? [])]))
    .catch(() => {});
  return toValidator(data, manifest.version);
}

/** Só para testes: esquece o que está na memória. */
export const forgetLoaded = () => loaded.clear();
