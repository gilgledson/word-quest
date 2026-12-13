/**
 * Dicionários do Construtor na Cloud Function: o mesmo arquivo (DAWG) que o app baixa, por versão.
 * Vem junto no deploy (functions/dict/<versão>.dawg, gerado por scripts/build-builder-dict.mjs); uma
 * versão que não está no pacote é buscada no Hosting e conferida pelo sha256 do nome.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DawgValidator } from "./builder/dictionary.js";

const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), "dict");
const HOST = "https://wordquest-online.web.app";
const cache = new Map();

/** Versão atual de cada idioma (a que partidas novas usam). */
export function currentVersion(lang) {
  const file = path.join(DIR, `${lang}.json`);
  return JSON.parse(fs.readFileSync(file, "utf8")).version;
}

const toValidator = (buf, version) =>
  new DawgValidator(
    new Uint32Array(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ),
    version,
  );

export async function dictionary(lang, version) {
  if (cache.has(version)) return cache.get(version);
  let buf;
  const local = path.join(DIR, `${version}.dawg`);
  if (fs.existsSync(local)) buf = fs.readFileSync(local);
  else {
    const res = await fetch(`${HOST}/dict/${lang}/${version}.dawg`);
    if (!res.ok) throw new Error(`dicionário ${version}: ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
  }
  const sum = crypto.createHash("sha256").update(buf).digest("hex");
  if (!version.endsWith(`-${sum.slice(0, 12)}`))
    throw new Error(`dicionário ${version} corrompido`);
  const v = toValidator(buf, version);
  cache.set(version, v);
  return v;
}
