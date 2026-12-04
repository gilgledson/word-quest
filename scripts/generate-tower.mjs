// Estoque de grades da Torre das Palavras (docs/planos/torre-das-palavras.md).
// Uso: node scripts/generate-tower.mjs [--lang en|es] [--only 6x6,7x7] [--count 40] [--seed 7]
//
// Gera, por tamanho, grades fáceis com o gerador das fases (generate-levels.mjs, que já passa pelo
// filtro de palavras impróprias de lib/filtro.mjs) e grava src/data[/<idioma>]/tower.json:
//   { "6x6": [Puzzle, ...], "7x7": [...], "8x8": [...] }
// As grades vão sem a "dica" longa (ficam leves). Ids estáveis ("torre-6-12"): renovar o estoque é
// acrescentar grades no fim, nunca trocar as que já existem (o andar retomado usa o id).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { LANG, appData } from "./lib/lang.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--"))
      acc.push([
        a.slice(2),
        all[i + 1]?.startsWith("--") || all[i + 1] === undefined
          ? true
          : all[i + 1],
      ]);
    return acc;
  }, []),
);
const here = path.dirname(
  new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
);
/** Quantas grades de cada tamanho (a primeira leva; o 8×8 é mais lento de gerar). */
const SIZES = {
  "6x6": { rows: 6, cols: 6, count: 40 },
  "7x7": { rows: 7, cols: 7, count: 40 },
  "8x8": { rows: 8, cols: 8, count: 20 },
};
const only = args.only ? String(args.only).split(",") : Object.keys(SIZES);
const out = path.join(appData, "tower.json");
const stock = fs.existsSync(out)
  ? JSON.parse(fs.readFileSync(out, "utf8"))
  : {};
const seed = Number(args.seed ?? 7);

for (const size of only) {
  const spec = SIZES[size];
  if (!spec) throw new Error(`Tamanho desconhecido: ${size}`);
  const count = Number(args.count ?? spec.count);
  const have = stock[size] ?? [];
  if (have.length >= count) {
    console.log(`${size}: já tem ${have.length} grades`);
    continue;
  }
  // O gerador das fases trabalha num arquivo de fases: as que já existem entram como usadas (a
  // regra de repetição vale para elas) e as novas ganham o número seguinte.
  const tmp = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "torre-")),
    `${size}.json`,
  );
  const n0 = have.length;
  const placeholders = Array.from({ length: count - n0 }, (_, i) => ({
    id: `torre-${spec.rows}-${n0 + i + 1}`,
    number: n0 + i + 1,
    world: "torre",
    difficulty: "torre",
    rows: spec.rows,
    cols: spec.cols,
    words: [],
  }));
  fs.writeFileSync(
    tmp,
    JSON.stringify(
      [...have.map((p, i) => ({ ...p, number: i + 1 })), ...placeholders],
      null,
      2,
    ),
  );
  try {
    execFileSync(
      process.execPath,
      [
        path.join(here, "generate-levels.mjs"),
        "--lang",
        LANG,
        "--out",
        tmp,
        "--rows",
        String(spec.rows),
        "--cols",
        String(spec.cols),
        "--only",
        placeholders.map((p) => p.number).join(","),
        "--seed",
        String(seed + spec.rows),
        // Uma palavra volta só 6 grades depois, e no máximo 8 vezes no tamanho.
        "--gap",
        "6",
        "--max-uses",
        "8",
      ],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
  } catch {
    // O gerador grava a cada grade: fica o que saiu antes da falha (a torre usa outro tamanho
    // quando falta este).
    console.warn(`${size}: o gerador parou; fica com as grades que saíram.`);
  }
  const made = JSON.parse(fs.readFileSync(tmp, "utf8")).filter(
    (p) => p.words.length,
  );
  if (!made.length) continue;
  stock[size] = made.map(({ number, ...p }) => ({
    ...p,
    number,
    // A dica fica de fora do estoque (a torre não mostra dicas).
    words: p.words.map(({ dica: _dica, ...w }) => w),
  }));
  fs.writeFileSync(out, JSON.stringify(stock) + "\n");
  console.log(`${size}: ${stock[size].length} grades em ${out}`);
}
