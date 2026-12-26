// Grande Livro das Palavras: catálogo de palavras colecionáveis por idioma.
//
//   node scripts/livro-palavras.mjs --lang pt              gera src/data/livro/pt.json + relatórios
//   node scripts/livro-palavras.mjs --lang pt --importar D  acrescenta classificações novas de D/out-pt-*.json
//   node scripts/livro-palavras.mjs --lang pt --check       só confere (falha se faltar classificação)
//
// Fonte travada: scripts/data[/<idioma>]/livro.json. Uma palavra já classificada NUNCA muda aqui; só
// entram palavras novas (com --importar). Mudanças de coleção/raridade são correções feitas à mão.
// Elegíveis: respostas da Aventura, das variantes (Diário) e da Torre do idioma.
// Raridade = estimativa editorial (não é medição de frequência): pesos em PESOS, cortes guardados em
// __meta.cortes na primeira importação e reaproveitados nas seguintes, para a escala não mudar.
import fs from "node:fs";
import path from "node:path";
import { LANG, appData, scriptData, strip } from "./lib/lang.mjs";

export const COLLECTIONS = [
  "animals",
  "nature",
  "food",
  "home",
  "body",
  "school",
  "sports",
  "jobs",
  "objects",
  "places",
  "actions",
  "feelings",
  "science",
  "culture",
];
export const RARITIES = ["comum", "incomum", "rara", "epica", "lendaria"];
/** Correções de dados antigos (respostas sem Ñ em variantes do espanhol). */
export const ALIASES = { es: { DANAR: "DAÑAR", LENA: "LEÑA" } };
const PESOS = { freq: 0.4, nivel: 0.3, complexidade: 0.2, comprimento: 0.1 };
const ALVO = [0.45, 0.3, 0.15, 0.07, 0.03];
const NIVEL = { facil: 0, medio: 0.5, dificil: 1 };
const AJUSTE = { flexao: -0.08, sigla: 0.05, nome: 0.05, regional: 0.05 };

/** Mesma chave do app (src/game/book.ts → bookKey). */
export const bookKey = (s) =>
  strip(String(s).normalize("NFC").trim().toUpperCase()).replace(
    /[^A-ZÑ]/g,
    "",
  );

const args = process.argv;
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const read = (f, fallback) =>
  fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : fallback;

// ---- Palavras elegíveis, com pista e primeira aparição ----
const levels = read(path.join(appData, "levels.json"), []);
const variants = read(path.join(appData, "level-variants.json"), {});
const tower = read(path.join(appData, "tower.json"), {});
const worlds = read(path.join(appData, "worlds.json"), []);
const catalogo = new Map(
  read(path.join(scriptData, "catalogo.json"), []).map((e) => [
    bookKey(e.palavra),
    e,
  ]),
);
const alias = ALIASES[LANG] ?? {};
const worldOf = new Map(levels.map((l) => [l.number, l.world]));

const eligible = new Map(); // chave → { clue, first, order, clues:Set }
function add(w, first, order) {
  const raw = bookKey(w.answer);
  const k = alias[raw] ?? raw;
  const e = eligible.get(k) ?? { clue: w.clue, first, order, clues: new Set() };
  e.clues.add(w.clue);
  if (order < e.order) Object.assign(e, { clue: w.clue, first, order });
  eligible.set(k, e);
}
for (const l of levels)
  for (const w of l.words) add(w, `L${l.number}`, l.number);
for (const [id, list] of Object.entries(variants)) {
  const n = levels.find((l) => l.id === id)?.number ?? 99;
  for (const v of list)
    for (const w of Array.isArray(v) ? v : v.words) add(w, `V${n}`, n + 0.5);
}
for (const [size, grids] of Object.entries(tower))
  for (const g of grids)
    for (const w of g.words) add(w, `T${size}`, 100 + parseInt(size));

// ---- Fonte travada ----
const srcFile = path.join(scriptData, "livro.json");
const src = read(srcFile, { __meta: {}, words: {} });

function score(e, k) {
  const cat = catalogo.get(k);
  const len = [...k].length;
  return (
    PESOS.freq * ((5 - e.f) / 4) +
    PESOS.nivel * (NIVEL[cat?.nivel] ?? 0) +
    PESOS.complexidade * ((e.x - 1) / 4) +
    PESOS.comprimento * Math.min(1, Math.max(0, (len - 3) / 6)) +
    (AJUSTE[e.m] ?? 0)
  );
}

const dir = opt("--importar");
if (dir) {
  const novos = {};
  const obs = [];
  for (const f of fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(`out-${LANG}-`))) {
    const data = read(path.join(dir, f), {});
    for (const [w, v] of Object.entries(data)) {
      if (w === "__obs") obs.push(...v);
      else {
        const raw = bookKey(w);
        novos[alias[raw] ?? raw] = {
          c: v[0],
          f: +v[1],
          x: +v[2],
          m: v[3] || "",
        };
      }
    }
  }
  for (const [k, e] of Object.entries(novos)) e.s = +score(e, k).toFixed(4);
  if (!src.__meta.cortes) {
    const all = Object.values(novos)
      .map((e) => e.s)
      .sort((a, b) => a - b);
    let acc = 0;
    src.__meta.cortes = ALVO.slice(0, 4).map((p) => {
      acc += p;
      return all[Math.min(all.length - 1, Math.floor(acc * all.length))];
    });
    src.__meta.pesos = PESOS;
  }
  const c = src.__meta.cortes;
  let added = 0;
  for (const [k, e] of Object.entries(novos)) {
    if (src.words[k]) continue; // travado: nunca muda o que já existe
    const r =
      e.s < c[0] ? 0 : e.s < c[1] ? 1 : e.s < c[2] ? 2 : e.s < c[3] ? 3 : 4;
    src.words[k] = { c: e.c, r, f: e.f, x: e.x, m: e.m, s: e.s };
    added++;
  }
  if (obs.length)
    src.__meta.obs = [...new Set([...(src.__meta.obs ?? []), ...obs])];
  const sorted = Object.fromEntries(
    Object.entries(src.words).sort(([a], [b]) => a.localeCompare(b)),
  );
  fs.writeFileSync(
    srcFile,
    JSON.stringify({ __meta: src.__meta, words: sorted }, null, 1) + "\n",
  );
  console.log(`${LANG}: ${added} palavras novas classificadas`);
}

// ---- Validação ----
const problems = [];
const unclassified = [...eligible.keys()].filter((k) => !src.words[k]);
for (const [k, e] of Object.entries(src.words)) {
  if (!COLLECTIONS.includes(e.c))
    problems.push(`${k}: coleção inválida "${e.c}"`);
  if (!(e.r >= 0 && e.r <= 4)) problems.push(`${k}: raridade inválida`);
}
const collisions = [...eligible].filter(([, e]) => e.clues.size > 1);
if (args.includes("--check") || !dir) {
  if (unclassified.length)
    problems.push(
      `${unclassified.length} sem classificação: ${unclassified.slice(0, 20).join(", ")}`,
    );
}

// ---- Catálogo do app ----
const outDir = path.join(
  appData.replace(/src\/data(\/\w\w)?$/, "src/data"),
  "livro",
);
const outFile = path.join(outDir, `${LANG}.json`);
const previous = read(outFile, { words: {} });
const words = {};
for (const [k, e] of [...eligible].sort(([a], [b]) => a.localeCompare(b))) {
  const s = src.words[k];
  if (s) words[k] = [COLLECTIONS.indexOf(s.c), s.r, e.clue];
}
// Palavra que já esteve no livro nunca sai: quem a coletou continua com ela, mesmo que a grade de
// onde veio tenha sido trocada (ex.: espanhol neutro, 18/12/2026). Fica com a entrada anterior.
const retired = [];
for (const [k, w] of Object.entries(previous.words))
  if (!words[k]) {
    words[k] = w;
    retired.push(k);
  }
for (const k of Object.keys(words).sort((a, b) => a.localeCompare(b))) {
  const w = words[k];
  delete words[k];
  words[k] = w;
}
// Número da figurinha no álbum (4º campo): fixo para sempre. Quem já tinha número no catálogo
// anterior mantém (se a coleção não mudou); as palavras novas entram no fim da coleção, em ordem
// alfabética. O app aplica a mesma regra a catálogos publicados sem número (src/game/album.ts).
const maxNo = COLLECTIONS.map(() => 0);
for (const [k, w] of Object.entries(words)) {
  const p = previous.words[k];
  if (p && p[0] === w[0] && Number.isInteger(p[3]) && p[3] > 0) {
    w[3] = p[3];
    maxNo[w[0]] = Math.max(maxNo[w[0]], p[3]);
  } else w.length = 3;
}
for (const [, w] of Object.entries(words))
  if (w.length < 4) w[3] = ++maxNo[w[0]];
const present = COLLECTIONS.filter((c, i) =>
  Object.values(words).some((w) => w[0] === i),
);
const catalog = {
  v: 1,
  lang: LANG,
  collections: COLLECTIONS,
  worlds: worlds.map((w) => w.id),
  words,
};

// ---- Relatório ----
const pct = (n, t) => `${((100 * n) / Math.max(1, t)).toFixed(1)}%`;
const total = Object.keys(words).length;
const byCol = COLLECTIONS.map((c, i) => [
  c,
  Object.values(words).filter((w) => w[0] === i).length,
]);
const byRar = RARITIES.map((r, i) => [
  r,
  Object.values(words).filter((w) => w[1] === i).length,
]);
const added = Object.keys(words).filter((k) => !previous.words[k]);
const removed = Object.keys(previous.words).filter((k) => !words[k]);
const changed = Object.keys(words).filter(
  (k) =>
    previous.words[k] &&
    (previous.words[k][0] !== words[k][0] ||
      previous.words[k][1] !== words[k][1]),
);
const firstOf = (k) => eligible.get(k)?.first ?? "fora das grades";
const levelNo = (k) => (/^[LV](\d+)/.exec(firstOf(k)) ?? [])[1];
const worldNo = (k) => {
  const n = +levelNo(k);
  return n ? worlds.findIndex((w) => w.id === worldOf.get(n)) + 1 : 0;
};
const rare = (min) => Object.keys(words).filter((k) => words[k][1] >= min);
const lines = [];
const L = (s = "") => lines.push(s);
L(`# Grande Livro: relatório (${LANG})`);
L();
L(
  `Raridade = **estimativa editorial** (frequência estimada 40%, dificuldade no catálogo 30%, complexidade 20%, comprimento 10%), não medição de frequência.`,
);
L();
L(
  `- Palavras no livro: **${total}** (elegíveis: ${eligible.size}; sem classificação: ${unclassified.length})`,
);
L(
  `- Adicionadas desde a última geração: ${added.length}${previous.v ? "" : " (primeira geração)"}; removidas: ${removed.length}; mudanças de coleção/raridade: ${changed.length}`,
);
if (removed.length) L(`  - Removidas: ${removed.join(", ")}`);
if (changed.length) L(`  - Mudanças: ${changed.join(", ")}`);
L();
L(`## Por coleção`);
L();
L(`| Coleção | Palavras | % | Aviso |`);
L(`|---|---:|---:|---|`);
for (const [c, n] of byCol)
  L(
    `| ${c} | ${n} | ${pct(n, total)} | ${n === 0 ? "vazia (não paga)" : n < 40 ? "pequena" : n > 200 ? "grande" : ""} |`,
  );
L();
L(`## Por raridade (referência 45/30/15/7/3%)`);
L();
L(`| Raridade | Palavras | % |`);
L(`|---|---:|---:|`);
for (const [r, n] of byRar) L(`| ${r} | ${n} | ${pct(n, total)} |`);
L();
L(`## Primeira aparição por raridade`);
L();
L(
  `| Raridade | Mundo 1 | Mundos 1–2 | Mundos 1–3 | Aventura (L/V) | Só Torre |`,
);
L(`|---|---:|---:|---:|---:|---:|`);
RARITIES.forEach((r, i) => {
  const ks = Object.keys(words).filter((k) => words[k][1] === i);
  const w = (m) => ks.filter((k) => worldNo(k) >= 1 && worldNo(k) <= m).length;
  L(
    `| ${r} | ${w(1)} | ${w(2)} | ${w(3)} | ${ks.filter((k) => levelNo(k)).length} | ${ks.filter((k) => !levelNo(k)).length} |`,
  );
});
L();
const early = Object.keys(words).filter((k) => /^L[123]$/.test(firstOf(k)));
L(`## Primeiras partidas (fases 1–3)`);
L();
L(
  `- Palavras nas fases 1–3: ${early.length} (fase 1: ${Object.keys(words).filter((k) => firstOf(k) === "L1").length})`,
);
for (let i = 1; i <= 4; i++)
  L(
    `- ${RARITIES[i]}: ${
      early
        .filter((k) => words[k][1] === i)
        .map((k) => `${k} (${firstOf(k)})`)
        .join(", ") || "nenhuma"
    }`,
  );
const avisos = [];
if (!rare(3).some((k) => worldNo(k) >= 1 && worldNo(k) <= 2))
  avisos.push("Nenhuma Épica ou Lendária nos mundos 1–2.");
if (!rare(4).some((k) => worldNo(k) >= 1 && worldNo(k) <= 4))
  avisos.push("Nenhuma Lendária até o mundo 4.");
if (!early.some((k) => words[k][1] >= 1))
  avisos.push("Nenhuma palavra Incomum ou acima nas fases 1–3.");
L();
L(`## Avisos`);
L();
for (const a of avisos) L(`- ${a}`);
if (!avisos.length) L(`- Nenhum.`);
L();
L(`## Possíveis colisões (mesma chave com pistas diferentes)`);
L();
if (!collisions.length) L(`- Nenhuma.`);
for (const [k, e] of collisions) L(`- ${k}: ${[...e.clues].join(" | ")}`);
const marked = Object.entries(src.words).filter(([k, e]) => words[k] && e.m);
L();
L(`## Marcas da classificação`);
L();
for (const m of ["sigla", "nome", "regional", "estranha"]) {
  const ks = marked.filter(([, e]) => e.m === m).map(([k]) => k);
  L(`- ${m} (${ks.length}): ${ks.join(", ") || "—"}`);
}
if (src.__meta.obs?.length) {
  L();
  L(`## Observações dos classificadores`);
  L();
  for (const o of src.__meta.obs) L(`- ${o}`);
}
if (problems.length) {
  L();
  L(`## Problemas`);
  L();
  for (const p of problems) L(`- ${p}`);
}

const raras = [`# Grande Livro: Épicas e Lendárias (${LANG})`, ""];
for (const i of [4, 3]) {
  const ks = rare(i)
    .filter((k) => words[k][1] === i)
    .sort(
      (a, b) =>
        (eligible.get(a)?.order ?? 999) - (eligible.get(b)?.order ?? 999),
    );
  raras.push(
    `## ${RARITIES[i]} (${ks.length})`,
    "",
    `| Palavra | Pista | Coleção | Primeira aparição |`,
    `|---|---|---|---|`,
  );
  for (const k of ks)
    raras.push(
      `| ${k} | ${words[k][2]} | ${COLLECTIONS[words[k][0]]} | ${firstOf(k)} |`,
    );
  raras.push("");
}

if (!args.includes("--check")) {
  fs.mkdirSync(outDir, { recursive: true });
  if (!unclassified.length)
    fs.writeFileSync(outFile, JSON.stringify(catalog) + "\n");
  fs.writeFileSync(
    path.join(scriptData, "livro-relatorio.md"),
    lines.join("\n") + "\n",
  );
  fs.writeFileSync(
    path.join(scriptData, "livro-raras.md"),
    raras.join("\n") + "\n",
  );
}
console.log(
  `${LANG}: ${total} no livro, coleções com palavras: ${present.length}/${COLLECTIONS.length}, sem classificação: ${unclassified.length}`,
);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
