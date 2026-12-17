/** Dicionário no aparelho: download com progresso, sha256, cache por versão, falhas e versão fixa. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { buildDawg } from "../../game/builder/dawg";
import {
  DictionaryError,
  forgetLoaded,
  loadDictionary,
  sha256,
} from "../../services/builderDictionary";
import { dictionaryStore } from "../../services/repository";

async function makeVersion(words: string[]) {
  const data = buildDawg([...words].sort());
  const buf = data.slice().buffer;
  const sum = await sha256(buf);
  return { buf, sum, version: `pt-${sum.slice(0, 12)}` };
}
function fakeFetch(
  files: Record<string, ArrayBuffer | object | "offline" | 404>,
) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    const key = Object.keys(files).find((k) => url.endsWith(k));
    const v = key ? files[key] : 404;
    if (v === "offline") throw new TypeError("Failed to fetch");
    if (v === 404) return new Response(null, { status: 404 });
    if (v instanceof ArrayBuffer)
      return new Response(v, {
        headers: { "content-length": String(v.byteLength) },
      });
    return new Response(JSON.stringify(v), {
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("dicionário no aparelho", () => {
  beforeEach(async () => {
    forgetLoaded();
    await dictionaryStore.prune("pt", new Set());
  });

  it("baixa a versão do manifest com progresso, confere e guarda; depois funciona sem internet", async () => {
    const v = await makeVersion(["CASA", "AMOR", "RATO"]);
    const manifest = {
      lang: "pt",
      version: v.version,
      sha256: v.sum,
      bytes: v.buf.byteLength,
      words: 3,
      url: `/dict/pt/${v.version}.dawg`,
    };
    const progress: number[] = [];
    const { f } = fakeFetch({
      "manifest.json": manifest,
      [`${v.version}.dawg`]: v.buf,
    });
    const d = await loadDictionary("pt", {
      fetcher: f,
      onProgress: (p) => progress.push(p),
    });
    expect(d.has("casa")).toBe(true);
    expect(d.has("xyz")).toBe(false);
    expect(progress.at(-1)).toBe(1);
    forgetLoaded();
    const offline = fakeFetch({ "manifest.json": "offline" });
    const again = await loadDictionary("pt", { fetcher: offline.f });
    expect(again.version).toBe(v.version);
  });

  it("arquivo com defeito é recusado (sha256) e nada é guardado", async () => {
    const v = await makeVersion(["CASA"]);
    const bad = new Uint32Array([1, 2, 3, 4]).buffer;
    const { f } = fakeFetch({
      "manifest.json": {
        lang: "pt",
        version: v.version,
        sha256: v.sum,
        bytes: 16,
        url: `/dict/pt/${v.version}.dawg`,
      },
      [`${v.version}.dawg`]: bad,
    });
    await expect(loadDictionary("pt", { fetcher: f })).rejects.toMatchObject({
      kind: "integrity",
    });
    expect(await dictionaryStore.get(v.version)).toBeUndefined();
  });

  it("sem internet e sem nada guardado: erro 'offline' (a tela mostra Tentar novamente)", async () => {
    const { f } = fakeFetch({ "manifest.json": "offline" });
    const err = await loadDictionary("pt", { fetcher: f }).catch((e) => e);
    expect(err).toBeInstanceOf(DictionaryError);
    expect(err.kind).toBe("offline");
  });

  it("partida em andamento continua com a versão dela mesmo com versão nova publicada", async () => {
    const old = await makeVersion(["CASA"]);
    const fresh = await makeVersion(["CASA", "CASAS"]);
    const a = fakeFetch({
      "manifest.json": {
        lang: "pt",
        version: old.version,
        sha256: old.sum,
        bytes: old.buf.byteLength,
        url: `/dict/pt/${old.version}.dawg`,
      },
      [`${old.version}.dawg`]: old.buf,
    });
    await loadDictionary("pt", { fetcher: a.f });
    forgetLoaded();
    // versão nova publicada; a partida guarda a antiga (keep) → a antiga não é apagada
    const b = fakeFetch({
      "manifest.json": {
        lang: "pt",
        version: fresh.version,
        sha256: fresh.sum,
        bytes: fresh.buf.byteLength,
        url: `/dict/pt/${fresh.version}.dawg`,
      },
      [`${fresh.version}.dawg`]: fresh.buf,
    });
    const latest = await loadDictionary("pt", {
      fetcher: b.f,
      keep: [old.version],
    });
    expect(latest.has("CASAS")).toBe(true);
    forgetLoaded();
    const pinned = await loadDictionary("pt", {
      version: old.version,
      fetcher: fakeFetch({}).f,
    });
    expect(pinned.version).toBe(old.version);
    expect(pinned.has("CASAS")).toBe(false);
  });
});
