// Copia o motor do Construtor de Palavras (src/game/builder/*.ts) para functions/builder/*.js, tirando
// só os tipos (o código é o mesmo, linha a linha). Assim o app, o bot e a Cloud Function validam as
// jogadas com exatamente as mesmas regras. Rode depois de mudar o motor; o teste
// src/tests/builder/functions-sync.test.ts falha se a cópia estiver desatualizada.
// Uso: node scripts/build-functions-builder.mjs [--check]
import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";

export const FILES = [
  "types",
  "rng",
  "config",
  "board",
  "tiles",
  "words",
  "game",
  "dawg",
  "dictionary",
  "movegen",
  "endgame",
  "bot",
];
const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const src = path.join(root, "src", "game", "builder");
const out = path.join(root, "functions", "builder");

export function compile(name) {
  const ts = fs.readFileSync(path.join(src, `${name}.ts`), "utf8");
  const js = stripTypeScriptTypes(ts, { mode: "strip" })
    .replace(/from "\.\/([a-z]+)\.ts"/g, 'from "./$1.js"')
    // o que era tipo vira espaço (acentos dos comentários viram espaço não separável): limpa
    .replace(/[\u00a0\u1680\u2000-\u200b\u202f\u205f\u3000\ufeff]/g, " ")
    .replace(/[ \t]+$/gm, "")
    // linhas que eram só `import type` / `export type` ficam em branco: tira o excesso
    .replace(/\n{3,}/g, "\n\n");
  return `// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/${name}.ts. Não edite.\n${js}`;
}

if (
  process.argv[1] &&
  import.meta.url.endsWith(path.basename(process.argv[1]))
) {
  const check = process.argv.includes("--check");
  fs.mkdirSync(out, { recursive: true });
  let stale = 0;
  for (const name of FILES) {
    const js = compile(name);
    const file = path.join(out, `${name}.js`);
    if (check) {
      if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== js) {
        console.error(`desatualizado: functions/builder/${name}.js`);
        stale++;
      }
    } else fs.writeFileSync(file, js);
  }
  if (stale) process.exit(1);
  console.log(
    check
      ? "functions/builder em dia"
      : `functions/builder: ${FILES.length} arquivos`,
  );
}
