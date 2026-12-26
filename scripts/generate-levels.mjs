// Uso: node scripts/generate-levels.mjs [--only 2,3] [--seed 1] [--molds 4000] [--nodes 3000] [--pool 10]
//        [--out src/data/levels.json] [--dry] [--report] [--reuse] [--gap 4 --max-uses 4 --max-long 3]
// Só usa palavras com pista revisada (scripts/data/clues*.txt, formato PALAVRA|Pista|nível) que existam
// no dicionário. Publica apenas grades completas e válidas. Com --only regenera só essas fases e
// preserva as demais (as palavras delas ficam fora do sorteio, para não repetir entre fases).
import fs from "node:fs";
import path from "node:path";
import { ROWS, COLS, setSize, makeMold, solve, rng } from "./lib/arrowword.mjs";
import { validateClues } from "./check-clues.mjs";
import { LANG, appData } from "./lib/lang.mjs";
import { usableEntries } from "./lib/filtro.mjs";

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
const seed = Number(args.seed ?? 1);
const molds = Number(args.molds ?? 4000);
const maxNodes = Number(args.nodes ?? 3000);
const pool = Number(args.pool ?? 10);
// --rows/--cols: grade menor que a 8×10 (Vila 6×6, Floresta 7×7, Deserto 7×8, Reino 8×8). O molde
// acompanha o tamanho: palavras de até uma linha/coluna, poucos blocos e o número de palavras
// proporcional à área (6×6 ≈ 7–14, 8×8 ≈ 13–26).
if (args.rows || args.cols)
  setSize(Number(args.rows ?? ROWS), Number(args.cols ?? COLS));
const area = ROWS * COLS;
const sizeMold =
  area < 80
    ? {
        minSlots: Number(args.minslots ?? Math.round(area * 0.2)),
        maxSlots: Math.round(area * 0.4),
        maxH: COLS - 1,
        maxV: ROWS - 1,
        maxBlocks: Number(args.blocks ?? (area <= 36 ? 2 : 3)),
        maxTwo: area <= 36 ? 2 : 3,
        minAvg: area <= 36 ? 3 : 3.3,
        maxLong: 0,
      }
    : {};
const here = path.dirname(
  new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
);
const out = args.out ?? path.join(appData, "levels.json");

// Dificuldade da fase = vocabulário e pistas (nível das palavras) e estrutura da grade; nunca o tamanho.
const PROFILE = {
  1: { tier: 1, minHard: 0, mold: { maxTwo: 5, minAvg: 3.4 }, label: "fácil" },
  2: {
    tier: 2,
    minHard: 6,
    mold: { maxTwo: 4, minAvg: 3.5, maxLong: 1 },
    label: "médio",
  },
  3: {
    tier: 3,
    minHard: 4,
    minMid: 12,
    mold: { maxTwo: 4, minAvg: 3.5, maxLong: 1 },
    label: "difícil",
  },
};
// Cinco fases por mundo, na ordem do mapa.
// Ids dos mundos de cada idioma (os mesmos de worlds.json): o inglês tem os seus.
const WORLD_IDS = {
  pt: [
    "vila",
    "floresta",
    "deserto",
    "reino",
    "ilhas",
    "montanhas",
    "vulcao",
    "oceano",
    "nuvens",
    "estrelas",
  ],
  en: [
    "village",
    "forest",
    "desert",
    "kingdom",
    "islands",
    "peaks",
    "volcano",
    "ocean",
    "clouds",
    "stars",
  ],
  es: [
    "aldea",
    "bosque",
    "desierto",
    "castillo",
    "islas",
    "montanas",
    "volcan",
    "mar",
    "nubes",
    "estrellas",
  ],
  fr: [
    "bourg",
    "foret",
    "dunes",
    "royaume",
    "iles",
    "sommets",
    "cratere",
    "abysses",
    "nuages",
    "etoiles",
  ],
}[LANG];
const worldOf = (n) =>
  WORLD_IDS[Math.min(WORLD_IDS.length - 1, Math.floor((n - 1) / 5))];
// Palavras que o gerador não sorteia: as obscuras abaixo e as do filtro do idioma (scripts/lib/filtro.mjs):
// as impróprias de bloqueadas.txt, as com termo proibido na pista ou na dica e as raras de evitar.txt.
// Elas continuam no catálogo: as grades antigas que já as usam seguem com pista e dica.
const OBSCURE = new Set("URU GNU IPE OSA OVA FEL AVO UAI HUM EGO".split(" "));
const valid = usableEntries(validateClues().valid, LANG);
// --dica-only: só palavras que já têm a pista completa (revisadas), para refazer uma fase sem trazer
// palavras novas sem revisão.
const all = new Map(
  valid
    .filter((e) => !OBSCURE.has(e.word) && (!args["dica-only"] || e.dica))
    .map((e) => [e.word, e]),
);
console.log(
  `${all.size} palavras com pista`,
  Object.fromEntries(
    [1, 2, 3].map((t) => [
      `nível ${t}`,
      [...all.values()].filter((e) => e.tier === t).length,
    ]),
  ),
);

const levels = JSON.parse(fs.readFileSync(out, "utf8"));
// --variant N:I refaz só a variante I (1 = a primeira) da fase N em level-variants.json; levels.json não
// muda. Com ela (ou com --all-grids) a regra de repetição conta TODAS as grades do idioma, fases e
// variantes (as variantes são a revanche, o reiniciar e o desafio diário), menos a que está sendo refeita.
const variantArg = args.variant
  ? String(args.variant).split(":").map(Number)
  : null;
const variantsPath = path.join(appData, "level-variants.json");
const variants =
  variantArg || args["all-grids"]
    ? JSON.parse(fs.readFileSync(variantsPath, "utf8"))
    : null;
const only = variantArg
  ? [variantArg[0]]
  : args.only
    ? String(args.only).split(",").map(Number)
    : levels.map((l) => l.number);
const used = new Set();
const uses = new Map();
// Regra de repetição (--gap G --max-uses M): uma palavra pode aparecer em até M fases, e duas fases
// com a mesma palavra ficam pelo menos G fases distantes (G = 4: a da fase 1 só volta na 5).
const GAP = args.gap !== undefined ? Number(args.gap) : null;
// --gap-short G: distância própria para palavras de até 3 letras (padrão: a mesma de --gap). Com 0, as
// curtas (as de ligação da grade) só respeitam o --max-uses.
const GAP_SHORT =
  args["gap-short"] !== undefined ? Number(args["gap-short"]) : GAP;
const MAX_USES = Number(args["max-uses"] ?? 4);
// --max-long L: limite próprio para palavras de 4 letras ou mais (padrão: o mesmo de --max-uses).
const MAX_LONG = Number(args["max-long"] ?? MAX_USES);
const usage = new Map(); // palavra -> números das fases que a usam (uma vez por grade)
const addUsage = (w, n) => usage.set(w, [...(usage.get(w) ?? []), n]);
const allowed = (w, n) => {
  const at = usage.get(w);
  if (!at) return true;
  const gap = w.length >= 4 ? GAP : GAP_SHORT;
  return (
    new Set(at).size < (w.length >= 4 ? MAX_LONG : MAX_USES) &&
    at.every((m) => Math.abs(m - n) >= gap)
  );
};
for (const l of levels)
  if (variantArg || !only.includes(l.number))
    for (const w of l.words) {
      used.add(w.answer.toUpperCase());
      addUsage(w.answer.toUpperCase(), l.number);
    }
for (const [id, list] of Object.entries(variants ?? {})) {
  const n = levels.find((l) => l.id === id)?.number;
  list.forEach((words, i) => {
    if (variantArg && n === variantArg[0] && i === variantArg[1] - 1) return;
    if (!variantArg && only.includes(n)) return;
    for (const w of words) addUsage(w.answer.toUpperCase(), n);
  });
}

const stats = { molds: 0 };
// --live: grava o andamento em public/live/progress.json (lido por public/live/index.html).
const live = args.live
  ? path.join(here, "..", "public", "live", "progress.json")
  : null;
let lastWrite = 0;
const done =
  live && args.keep && fs.existsSync(live)
    ? JSON.parse(fs.readFileSync(live, "utf8")).done
    : [];
const publish = (state, force = false) => {
  if (!live) return;
  const now = Date.now();
  if (!force && now - lastWrite < 120) return;
  lastWrite = now;
  fs.mkdirSync(path.dirname(live), { recursive: true });
  try {
    fs.writeFileSync(live, JSON.stringify({ ...state, done }));
  } catch {
    /* O navegador pode estar lendo o arquivo; a próxima escrita corrige. */
  }
};
for (const n of only) {
  const base = PROFILE[args.profile ?? 1];
  // --two/--three/--minavg/--slots limitam as palavras curtas: sem repetir palavra entre as 25 fases,
  // o catálogo de 2 e 3 letras (pequeno) precisa render.
  const profile = {
    ...base,
    ...(args.tier !== undefined && {
      tier: Number(args.tier),
      minHard: 0,
      minMid: 0,
    }),
    // --hard/--mid: quantas palavras do nível do perfil (e de nível 2 ou mais) a grade precisa ter.
    // Nas grades 8×8 (cerca de 14 palavras) o mínimo do perfil não cabe no vocabulário médio.
    ...(args.hard !== undefined && { minHard: Number(args.hard) }),
    ...(args.mid !== undefined && { minMid: Number(args.mid) }),
    mold: {
      ...base.mold,
      ...sizeMold,
      ...(args.two !== undefined && { maxTwo: Number(args.two) }),
      ...(args.three !== undefined && { maxThree: Number(args.three) }),
      ...(args.minavg !== undefined && { minAvg: Number(args.minavg) }),
      ...(args.maxslots !== undefined && { maxSlots: Number(args.maxslots) }),
    },
  };
  const rand = rng(seed * 1000 + n);
  const entries = [...all.values()].filter(
    (e) =>
      e.tier <= profile.tier &&
      (GAP !== null
        ? allowed(e.word, n)
        : args.reuse ||
          !used.has(e.word) ||
          (args["reuse-short"] && e.word.length <= 3)),
  );
  const byLen = {};
  for (const e of entries) (byLen[e.word.length] ??= []).push(e.word);
  const tierOf = (w) => all.get(w).tier;
  // Quanto maior, antes entra no sorteio da busca: palavras longas e de nível maior primeiro; as já
  // usadas (só curtas, com --reuse-short) por último, as menos repetidas antes.
  const prefer = (w) =>
    (tierOf(w) - 1) * (args.easyFirst ? -1.5 : 0.35) +
    Math.max(0, w.length - 4) * 0.12 -
    (used.has(w) ? 0.8 : 0) -
    (usage.get(w)?.length ?? uses.get(w) ?? 0) * Number(args.penalty ?? 0.3);
  // Pelo menos uma casa de pista dupla (duas palavras saindo da mesma casa, em setas diferentes).
  const hasDouble = (mold) => {
    const seen = new Map();
    for (const sl of mold.slots) {
      const k = `${sl.clueRow},${sl.clueCol}`;
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    return [...seen.values()].some((c) => c === 2);
  };
  const accept = (res, mold) => {
    if (!hasDouble(mold)) return false;
    const hard = res.words.filter((w) => tierOf(w) === profile.tier).length;
    const mid = res.words.filter((w) => tierOf(w) >= 2).length;
    return (
      (profile.tier === 1 || hard >= profile.minHard) &&
      mid >= (profile.minMid ?? 0)
    );
  };
  const score = ({ mold, res }) =>
    mold.slots.reduce((sum, sl) => sum + sl.len * sl.len, 0) -
    6 * mold.slots.filter((sl) => sl.len === 2).length -
    3 * mold.slots.filter((sl) => sl.len === 3).length +
    4 * res.words.reduce((sum, w) => sum + tierOf(w) - 1, 0);
  const candidates = [];
  const budget = stats.molds + molds;
  while (candidates.length < pool && stats.molds < budget) {
    stats.molds++;
    const mold = makeMold(rand, profile.mold);
    if (!mold) continue;
    const cells = (letters) =>
      Array.from({ length: ROWS * COLS }, (_, k) =>
        mold.grid[k] === "L"
          ? (letters?.[k] ?? "")
          : mold.grid[k] === "C"
            ? "#"
            : "·",
      );
    const base = {
      level: n,
      mold: stats.molds,
      molds: molds,
      slots: mold.slots.length,
    };
    publish({ ...base, status: "novo molde", cells: cells(), nodes: 0 }, true);
    const res = solve(mold, byLen, rand, {
      maxNodes,
      width: Number(args.width ?? 6),
      prefer,
      onStep: (letters, nodes) =>
        publish({
          ...base,
          status: "preenchendo",
          cells: cells(letters),
          nodes,
        }),
    });
    if (!res.failed)
      publish(
        {
          ...base,
          status: "grade completa",
          cells: cells(res.letters),
          nodes: res.nodes,
        },
        true,
      );
    if (!res.failed) stats.solved = (stats.solved ?? 0) + 1;
    if (!res.failed && accept(res, mold)) candidates.push({ mold, res });
  }
  if (!candidates.length) {
    console.error(
      `FALHOU fase ${n} após ${stats.molds} moldes (${stats.solved ?? 0} grades resolvidas)`,
    );
    process.exit(1);
  }
  const { mold, res } = candidates.sort((a, b) => score(b) - score(a))[0];
  done.push({
    level: n,
    cells: Array.from({ length: ROWS * COLS }, (_, k) =>
      mold.grid[k] === "L" ? res.letters[k] : mold.grid[k] === "C" ? "#" : "·",
    ),
  });
  publish(
    {
      level: n,
      status: "fase concluída",
      cells: done.at(-1).cells,
      nodes: 0,
      mold: stats.molds,
      molds,
      slots: mold.slots.length,
    },
    true,
  );
  for (const w of res.words) {
    used.add(w);
    uses.set(w, (uses.get(w) ?? 0) + 1);
    addUsage(w, n);
  }
  const old = levels.find((l) => l.number === n);
  const level = {
    id: old?.id ?? `${worldOf(n)}-${n}`,
    number: n,
    world: old?.world ?? worldOf(n),
    difficulty: old?.difficulty ?? profile.label,
    rows: ROWS,
    cols: COLS,
    words: mold.slots.map((s, i) => ({
      id: res.words[i].toLowerCase(),
      clue: all.get(res.words[i]).clue,
      ...(all.get(res.words[i]).dica && { dica: all.get(res.words[i]).dica }),
      answer: res.words[i],
      direction: s.dir === "h" ? "horizontal" : "vertical",
      startRow: s.row,
      startCol: s.col,
      clueRow: s.clueRow,
      clueCol: s.clueCol,
      arrow: s.dir === "h" ? "right" : "down",
    })),
  };
  if (variantArg) {
    // --variant-out arquivo: grava só as palavras da grade nova ali (para comparar várias seeds).
    if (args["variant-out"])
      fs.writeFileSync(args["variant-out"], JSON.stringify(level.words));
    else if (!args.dry) {
      (variants[level.id] ??= [])[variantArg[1] - 1] = level.words;
      fs.writeFileSync(variantsPath, JSON.stringify(variants, null, 2) + "\n");
    }
  } else {
    const at = levels.findIndex((l) => l.number === n);
    if (at < 0) levels.push(level);
    else levels[at] = level;
  }
  // Grava a cada fase: uma falha adiante não perde o que já saiu (retome com --only das restantes).
  if (!args.dry && !variantArg) {
    levels.sort((a, b) => a.number - b.number);
    fs.writeFileSync(out, JSON.stringify(levels, null, 2) + "\n");
  }
  const lens = mold.slots.map((s) => s.len);
  console.log(
    `fase ${n} (${profile.label}): ${mold.slots.length} palavras, ` +
      `${lens.filter((l) => l <= 3).length} de até 3 letras, ` +
      `${res.words.filter((w) => tierOf(w) === 2).length} médias, ` +
      `${res.words.filter((w) => tierOf(w) === 3).length} difíceis, moldes ${stats.molds}`,
  );
  console.log(
    Array.from({ length: ROWS }, (_, r) =>
      Array.from({ length: COLS }, (_, c) => {
        const k = r * COLS + c;
        return mold.grid[k] === "L"
          ? res.letters[k]
          : mold.grid[k] === "C"
            ? "#"
            : "·";
      }).join(" "),
    ).join("\n"),
  );
  if (args.report) {
    const count = {};
    for (const sl of mold.slots)
      for (const k of sl.cells) count[k] = (count[k] ?? 0) + 1;
    mold.slots.forEach((sl, i) => {
      const pattern = sl.cells.map((k, j) =>
        count[k] > 1 ? res.words[i][j] : ".",
      );
      const re = new RegExp(`^${pattern.join("")}$`);
      const alts = [...all.keys()].filter(
        (w) => w.length === sl.len && w !== res.words[i] && re.test(w),
      );
      console.log(
        `  ${sl.dir}${i} ${res.words[i]} «${all.get(res.words[i]).clue}»` +
          (alts.length
            ? `  ALT: ${alts.map((w) => `${w} «${all.get(w).clue}»`).join(" · ")}`
            : ""),
      );
    });
  }
}
if (args.dry) process.exit(0);
if (variantArg) {
  console.log(`gravado em ${args["variant-out"] ?? variantsPath}`);
  process.exit(0);
}
levels.sort((a, b) => a.number - b.number);
fs.writeFileSync(out, JSON.stringify(levels, null, 2) + "\n");
console.log(`gravado em ${out}`);
