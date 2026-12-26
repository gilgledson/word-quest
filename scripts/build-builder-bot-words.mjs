// Vocabulário do BOT do Construtor de Palavras: as palavras curadas do jogo (catálogo das fases,
// com pistas revisadas, sem palavras ofensivas: scripts/data/<idioma>/catalogo.json), sem acento.
// O bot só joga palavras comuns daqui (e os plurais delas que o dicionário aceita); o jogador pode
// jogar qualquer palavra do dicionário completo. Gera src/data/builder/bot-words-<idioma>.json.
// Uso: node scripts/build-builder-bot-words.mjs
import fs from "node:fs";
import path from "node:path";
import { strip } from "./lib/lang.mjs";
import { loadFilter } from "./lib/filtro.mjs";

const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
for (const lang of ["pt", "es", "en", "fr"]) {
  // Fora também as impróprias de bloqueadas.txt (o catálogo ainda guarda algumas, só sem uso nas grades).
  const { blocked } = loadFilter(lang);
  const file = path.join(
    root,
    "scripts",
    "data",
    ...(lang === "pt" ? [] : [lang]),
    "catalogo.json",
  );
  const avoid = new Set(
    fs
      .readFileSync(
        path.join(
          root,
          "scripts",
          "data",
          ...(lang === "pt" ? [] : [lang]),
          "evitar.txt",
        ),
        "utf8",
      )
      .split(/\r?\n/)
      .map((w) => w.trim().toUpperCase())
      .filter(Boolean),
  );
  const words = [
    ...new Set(
      JSON.parse(fs.readFileSync(file, "utf8"))
        .map((e) => strip(String(e.palavra ?? "")).toUpperCase())
        .filter(
          (w) => /^[A-ZÑ]{2,15}$/.test(w) && !avoid.has(w) && !blocked(w),
        ),
    ),
  ].sort();
  const out = path.join(
    root,
    "src",
    "data",
    "builder",
    `bot-words-${lang}.json`,
  );
  fs.writeFileSync(out, JSON.stringify(words) + "\n");
  console.log(
    `${lang}: ${words.length} palavras → ${path.relative(root, out)}`,
  );
}
