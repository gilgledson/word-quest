// Dicionário do Construtor de Palavras: transforma a lista de palavras de um idioma (gerada por
// build-dictionary.mjs / build-dictionary-en.mjs com --max 15) num DAWG binário, publicado no Hosting
// em /dict/<idioma>/<versão>.dawg, com o manifest.json que o app lê (versão, sha256, tamanho).
// A versão é o começo do sha256: um arquivo nunca muda depois de publicado (cache imutável).
// Também copia o arquivo para functions/dict/, onde a Cloud Function valida as jogadas online.
//
// Uso: node scripts/build-builder-dict.mjs --lang pt <lista.txt>
// Nada é publicado aqui: o deploy (firebase deploy --only hosting,functions) é um passo à parte.
// Política de palavras e licenças: docs/LICENSES-dicionarios.md.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildDawg, Dawg } from "../src/game/builder/dawg.ts";

const argv = process.argv.slice(2);
const at = argv.indexOf("--lang");
const lang = at >= 0 ? argv[at + 1] : "pt";
const input = argv.filter(
  (a, i) => a !== "--lang" && argv[i - 1] !== "--lang",
)[0];
if (!["pt", "es", "en", "fr"].includes(lang) || !input) {
  console.error(
    "Uso: node scripts/build-builder-dict.mjs --lang pt|es|en|fr <lista.txt>",
  );
  process.exit(1);
}
const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
/** Palavras de 2 (e, no pt/es, de 3) letras aceitas: só as da lista curada. */
const SHORT = Object.fromEntries(
  Object.entries(
    JSON.parse(
      fs.readFileSync(
        path.join(root, "scripts", "data", "builder-curtas.json"),
        "utf8",
      ),
    )[lang] ?? {},
  ).map(([len, list]) => [
    Number(len),
    new Set(String(list).split(/\s+/).filter(Boolean)),
  ]),
);
const words = fs
  .readFileSync(input, "utf8")
  .split(/\r?\n/)
  .map((w) => w.trim())
  .filter((w) => /^[A-ZÑ]{2,15}$/.test(w))
  // sem vogal não é palavra de jogo (siglas e unidades como "KM", "CM")
  .filter(
    (w) =>
      /[AEIOU]/.test(w) || ((lang === "en" || lang === "fr") && /Y/.test(w)),
  )
  // palavras curtas: só as da lista curada (scripts/data/builder-curtas.json)
  .filter((w) => !SHORT[w.length] || SHORT[w.length].has(w));
const sorted = [...new Set(words)].sort();
const started = Date.now();
const data = buildDawg(sorted);
const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
const version = `${lang}-${sha256.slice(0, 12)}`;
// confere: toda palavra da lista está no DAWG, e uma amostra de não-palavras não está
const dawg = new Dawg(data);
for (const w of sorted) if (!dawg.has(w)) throw new Error(`faltou ${w}`);
for (const w of ["QQQ", "XZXZ", "AAAAAAA"])
  if (dawg.has(w)) throw new Error(`sobrou ${w}`);

const hostDir = path.join(root, "content", "hosting", "dict", lang);
const fnDir = path.join(root, "functions", "dict");
fs.mkdirSync(hostDir, { recursive: true });
fs.mkdirSync(fnDir, { recursive: true });
fs.writeFileSync(path.join(hostDir, `${version}.dawg`), bytes);
fs.writeFileSync(path.join(fnDir, `${version}.dawg`), bytes);
const manifest = {
  lang,
  version,
  sha256,
  bytes: bytes.length,
  words: sorted.length,
  url: `/dict/${lang}/${version}.dawg`,
  builtAt: new Date().toISOString(),
};
fs.writeFileSync(
  path.join(hostDir, "manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
// A Function começa partidas novas com esta versão e mantém as antigas (os .dawg não são apagados).
fs.writeFileSync(
  path.join(fnDir, `${lang}.json`),
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log(
  `${lang}: ${sorted.length} palavras → ${(bytes.length / 1e6).toFixed(2)} MB (${version}) em ${((Date.now() - started) / 1000).toFixed(1)} s`,
);
