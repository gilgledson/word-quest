// Uso: node scripts/refazer-variantes.mjs --lang pt [--seeds 3] [--rounds 6] [--from 6] [--list]
//        [--targets vulcao-31:1,oceano-40:2]
// Refaz as variantes da Aventura que repetem demais as palavras de outras grades. A regra é a de
// src/tests/repeticao-fases.test.ts para TODAS as grades do idioma (fases e variantes, que são a
// revanche, o reiniciar e o desafio diário):
//   - palavra de 4 letras ou mais: em no máximo MAX_LONG fases e nunca em duas grades a menos de GAP
//     fases (nem em duas grades da mesma fase);
//   - duas grades quaisquer dividem no máximo MAX_PAIR das palavras.
// Escolhe as grades a refazer (só variantes, a partir da fase --from), e refaz cada uma com
// generate-levels.mjs --variant, várias seeds em paralelo, ficando com a que menos repete. As fases
// (levels.json) não mudam: o progresso do jogador (estrelas, Livro) é por fase e por palavra achada.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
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
export const MAX_LONG = 4;
export const GAP = 3;
export const MAX_SHORT = Number(args["max-uses"] ?? 14);
const MAX_PAIR = 0.4;
const SEEDS = Number(args.seeds ?? 3);
const ROUNDS = Number(args.rounds ?? 6);
const FROM = Number(args.from ?? 6);
// --to N: só refaz variantes até a fase N (para dividir o trabalho em lotes paralelos distantes).
const TO = Number(args.to ?? 99);
const here = path.dirname(new URL(import.meta.url).pathname);
const levelsPath = path.join(appData, "levels.json");
const variantsPath = path.join(appData, "level-variants.json");
const levels = JSON.parse(fs.readFileSync(levelsPath, "utf8"));
const variants = JSON.parse(fs.readFileSync(variantsPath, "utf8"));
const numberOf = Object.fromEntries(levels.map((l) => [l.id, l.number]));

const grids = () => [
  ...levels.map((l) => ({
    key: `${l.id}:0`,
    n: l.number,
    v: 0,
    w: new Set(l.words.map((x) => x.answer)),
  })),
  ...Object.entries(variants).flatMap(([id, list]) =>
    list.map((g, i) => ({
      key: `${id}:${i + 1}`,
      n: numberOf[id],
      v: i + 1,
      w: new Set(g.map((x) => x.answer)),
    })),
  ),
];

/** Quebras da regra, com o peso de cada grade nelas. */
function violations(list) {
  const by = new Map();
  for (const g of list)
    for (const w of g.w)
      if (w.length >= 4) (by.get(w) ?? by.set(w, []).get(w)).push(g);
  const score = new Map();
  const add = (g, s) => score.set(g, (score.get(g) ?? 0) + s);
  let total = 0;
  for (const [, at] of by) {
    const phases = new Set(at.map((g) => g.n)).size;
    if (phases > MAX_LONG) {
      total++;
      for (const g of at) add(g, (phases - MAX_LONG) / at.length);
    }
    for (let i = 0; i < at.length; i++)
      for (let j = i + 1; j < at.length; j++)
        if (Math.abs(at[i].n - at[j].n) < GAP) {
          total++;
          add(at[i], 1);
          add(at[j], 1);
        }
  }
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      const shared = [...a.w].filter((w) => b.w.has(w)).length;
      if (shared / Math.min(a.w.size, b.w.size) > MAX_PAIR) {
        total++;
        add(a, 5);
        add(b, 5);
      }
    }
  return { total, score };
}

/** Variantes a refazer: a cada passo sai a que mais quebra a regra, até não sobrar quebra. */
function pickTargets() {
  let list = grids();
  const out = [];
  for (;;) {
    const { total, score } = violations(list);
    if (!total) break;
    const ok = [...score].filter(([g]) => g.v > 0 && g.n >= FROM && g.n <= TO);
    if (!ok.length) break;
    const [g] = ok.sort((a, b) => b[1] - a[1])[0];
    out.push(g);
    list = list.filter((x) => x !== g);
  }
  const left = violations(list).total;
  return { targets: out.sort((a, b) => a.n - b.n || a.v - b.v), left };
}

/** Parâmetros do gerador para a fase (scripts/README.md). */
function params(n) {
  const l = levels.find((x) => x.number === n);
  const base = ["--rows", l.rows, "--cols", l.cols];
  if (n <= 25) return base;
  if (n <= 35 || LANG !== "pt") return [...base, "--profile", 2, "--hard", 2];
  return [...base, "--profile", 3, "--hard", 1, "--mid", 4];
}

function run(n, v, seed, molds, file) {
  const cmd = [
    path.join(here, "generate-levels.mjs"),
    "--lang",
    LANG,
    "--variant",
    `${n}:${v}`,
    "--variant-out",
    file,
    "--seed",
    seed,
    "--pool",
    1,
    "--molds",
    molds,
    "--dica-only",
    "--penalty",
    1.5,
    "--gap",
    GAP,
    "--gap-short",
    0,
    "--max-long",
    MAX_LONG,
    "--max-uses",
    MAX_SHORT,
    ...params(n),
  ].map(String);
  return new Promise((resolve) => {
    const p = spawn(process.execPath, cmd, { stdio: "ignore" });
    p.on("exit", (code) => resolve(code === 0 && fs.existsSync(file)));
  });
}

/** Quanto menor, melhor: palavras que já estão em outras grades e, depois, palavras curtas. */
function cost(words, key) {
  const others = grids().filter((g) => g.key !== key);
  const all = new Set(others.flatMap((g) => [...g.w]));
  const set = new Set(words.map((w) => w.answer));
  const worstPair = Math.max(
    ...others.map(
      (g) =>
        [...set].filter((w) => g.w.has(w)).length /
        Math.min(set.size, g.w.size),
    ),
  );
  if (worstPair > MAX_PAIR) return Infinity;
  const repeated = [...set].filter((w) => all.has(w)).length;
  const short = words.filter((w) => w.answer.length <= 3).length;
  return repeated / set.size + (short / words.length) * 0.5;
}

const { targets, left } = pickTargets();
console.log(
  `${LANG}: ${targets.length} variantes a refazer (${left} quebras ficam nas fases ou antes da fase ${FROM})`,
);
console.log(targets.map((g) => g.key).join(", "));
const extra = args.targets ? String(args.targets).split(",") : [];
if (args.list) process.exit(0);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `variantes-${LANG}-`));
const todo = [...new Set([...targets.map((g) => g.key), ...extra])].map(
  (key) => {
    const [id, v] = key.split(":");
    return { id, n: numberOf[id], v: Number(v), key };
  },
);
const failed = [];
for (const t of todo) {
  Object.assign(variants, JSON.parse(fs.readFileSync(variantsPath, "utf8")));
  let best = null;
  for (let r = 0; r < ROUNDS && !best; r++) {
    const molds = 6000 + r * 3000;
    const seeds = Array.from(
      { length: SEEDS },
      (_, i) => 100 + t.v * 37 + r * SEEDS + i,
    );
    const done = await Promise.all(
      seeds.map(async (s) => {
        const file = path.join(tmp, `${t.id}-${t.v}-${s}.json`);
        return (await run(t.n, t.v, s, molds, file)) ? file : null;
      }),
    );
    for (const file of done.filter(Boolean)) {
      const words = JSON.parse(fs.readFileSync(file, "utf8"));
      const c = cost(words, t.key);
      if (c < Infinity && (!best || c < best.c)) best = { words, c };
    }
  }
  if (!best) {
    failed.push(t.key);
    console.log(`  ${t.key}: não fechou`);
    continue;
  }
  // Relê o arquivo antes de gravar: outro lote (--from/--to) pode ter gravado outra variante.
  Object.assign(variants, JSON.parse(fs.readFileSync(variantsPath, "utf8")));
  variants[t.id][t.v - 1] = best.words;
  fs.writeFileSync(variantsPath, JSON.stringify(variants, null, 2) + "\n");
  console.log(
    `  ${t.key}: ${best.words.map((w) => w.answer).join(" ")} (${best.c.toFixed(2)})`,
  );
}
const after = pickTargets();
console.log(
  `${LANG}: pronto. Falharam: ${failed.join(", ") || "nenhuma"}. Ainda quebram a regra: ${after.targets.map((g) => g.key).join(", ") || "nenhuma"} (+${after.left} fora do alcance)`,
);
