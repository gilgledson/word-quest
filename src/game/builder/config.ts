/**
 * Construtor de Palavras: TODO o balanceamento mora aqui (tamanhos, peças, pontos, letras, fim,
 * recompensas). Fases da aventura, Casual e duelo só escolhem um preset e sobrescrevem campos.
 */
import type {
  BotLevel,
  BuilderConfig,
  BuilderLang,
  PresetId,
} from "./types.ts";

/**
 * Tamanhos de tabuleiro oferecidos. Só 7×7 e 9×9: casas grandes no celular valem mais que um
 * tabuleiro maior (pedido do dono em 1/12/2026). O motor ainda aceita 11 e 13 (partidas antigas).
 */
export const BOARD_SIZES = [7, 9] as const;

export const DEFAULT_CONFIG: BuilderConfig = {
  lang: "pt",
  players: 2,
  boardSize: 9,
  totalTiles: 50,
  rackSize: 7,
  minWordLength: 2,
  turnSeconds: 60,
  fullRackBonus: 30,
  multiWordBonus: 5,
  maxScorelessTurns: 4,
  endCondition: "bag_empty_and_rack_empty",
  rackPenalty: false,
  premiums: "classic",
  difficulty: "intermediario",
  connectHints: false,
  allowItems: false,
};

/** Presets de duração (partidas curtas primeiro: é um jogo casual de celular). */
export const PRESETS: Record<PresetId, Partial<BuilderConfig>> = {
  tutorial: {
    boardSize: 7,
    totalTiles: 24,
    difficulty: "iniciante",
    connectHints: true,
    premiums: "light",
    turnSeconds: null,
  },
  rapida: {
    boardSize: 7,
    totalTiles: 30,
    difficulty: "facil",
    connectHints: true,
    premiums: "light",
  },
  facil: {
    boardSize: 9,
    totalTiles: 40,
    difficulty: "facil",
    connectHints: true,
  },
  normal: { boardSize: 9, totalTiles: 50, difficulty: "intermediario" },
  avancada: { boardSize: 9, totalTiles: 64, difficulty: "dificil" },
};
/** Presets oferecidos no duelo online. */
export const ONLINE_PRESETS: PresetId[] = ["rapida", "normal", "avancada"];

export function makeConfig(
  preset: PresetId = "normal",
  overrides: Partial<BuilderConfig> = {},
): BuilderConfig {
  return { ...DEFAULT_CONFIG, ...PRESETS[preset], ...overrides };
}

/** Configuração competitiva (duelo online): sem ajuda visual e sem consumíveis. */
export const competitive = (c: BuilderConfig): BuilderConfig => ({
  ...c,
  connectHints: false,
  allowItems: false,
});

/** Letras de cada idioma: pontos e peso na composição do saco. */
export interface LetterSpec {
  points: number;
  weight: number;
}
export const VOWELS: Record<BuilderLang, string> = {
  pt: "AEIOU",
  es: "AEIOU",
  en: "AEIOU",
  fr: "AEIOUY",
};

const spec = (
  points: Record<string, number>,
  weights: Record<string, number>,
): Record<string, LetterSpec> =>
  Object.fromEntries(
    Object.keys(points).map((l) => [
      l,
      { points: points[l], weight: weights[l] ?? 0 },
    ]),
  );
const byGroup = (groups: [number, string][]) =>
  Object.fromEntries(
    groups.flatMap(([p, letters]) => [...letters].map((l) => [l, p])),
  );

export const LETTERS: Record<BuilderLang, Record<string, LetterSpec>> = {
  // Proposta do dono (pt): K, W e Y valem 10 mas não entram no saco (quase não há palavras com elas).
  pt: spec(
    byGroup([
      [1, "AEIORS"],
      [2, "DLMNTU"],
      [3, "BCPG"],
      [4, "FHV"],
      [5, "J"],
      [8, "XZ"],
      [10, "QKWY"],
    ]),
    {
      A: 12,
      E: 11,
      I: 8,
      O: 9,
      U: 4,
      S: 8,
      R: 6,
      M: 5,
      T: 5,
      C: 5,
      D: 5,
      N: 5,
      L: 5,
      P: 4,
      B: 3,
      G: 2,
      F: 2,
      V: 2,
      H: 1,
      Q: 1,
      J: 1,
      X: 1,
      Z: 1,
    },
  ),
  es: spec(
    byGroup([
      [1, "AEIOUSRNLT"],
      [2, "CDG"],
      [3, "BMP"],
      [4, "FHVY"],
      [5, "Q"],
      [8, "JÑX"],
      [10, "ZKW"],
    ]),
    {
      A: 12,
      E: 12,
      I: 6,
      O: 9,
      U: 5,
      S: 6,
      R: 6,
      N: 5,
      L: 4,
      D: 5,
      T: 4,
      C: 4,
      M: 3,
      P: 2,
      B: 2,
      G: 2,
      F: 1,
      V: 1,
      H: 1,
      Q: 1,
      J: 1,
      Ñ: 1,
      X: 1,
      Z: 1,
      Y: 1,
    },
  ),
  en: spec(
    byGroup([
      [1, "AEIOULNSTR"],
      [2, "DG"],
      [3, "BCMP"],
      [4, "FHVWY"],
      [5, "K"],
      [8, "JX"],
      [10, "QZ"],
    ]),
    {
      A: 9,
      B: 2,
      C: 2,
      D: 4,
      E: 12,
      F: 2,
      G: 3,
      H: 2,
      I: 9,
      J: 1,
      K: 1,
      L: 4,
      M: 2,
      N: 6,
      O: 8,
      P: 2,
      Q: 1,
      R: 6,
      S: 4,
      T: 6,
      U: 4,
      V: 2,
      W: 2,
      X: 1,
      Y: 2,
      Z: 1,
    },
  ),
  // Francês: pontos e proporção do Scrabble francês (sem os curingas). K e W valem 10 mas não entram
  // no saco (quase não há palavras com elas), como no português.
  fr: spec(
    byGroup([
      [1, "EAINORSTUL"],
      [2, "DMG"],
      [3, "BCP"],
      [4, "FHV"],
      [8, "JQ"],
      [10, "KWXYZ"],
    ]),
    {
      E: 15,
      A: 9,
      I: 8,
      N: 6,
      O: 6,
      R: 6,
      S: 6,
      T: 6,
      U: 6,
      L: 5,
      D: 3,
      M: 3,
      G: 2,
      B: 2,
      C: 2,
      P: 2,
      F: 2,
      H: 2,
      V: 2,
      J: 1,
      Q: 1,
      X: 1,
      Y: 1,
      Z: 1,
    },
  ),
};

export const letterPoints = (lang: BuilderLang, letter: string) =>
  LETTERS[lang][letter]?.points ?? 0;

/** Faixa de vogais do saco (fração do total). */
export const VOWEL_SHARE = { min: 0.4, max: 0.48 };
/** Ocupação máxima do tabuleiro pelas peças da partida. */
export const MAX_BOARD_FILL = 0.85;

/**
 * Composição do saco com `total` peças: divide os pesos pelo método do maior resto e acerta a fração
 * de vogais para ficar entre VOWEL_SHARE.min e .max. Sempre soma exatamente `total`.
 */
export function composition(
  lang: BuilderLang,
  total: number,
): Record<string, number> {
  const letters = Object.entries(LETTERS[lang]).filter(([, s]) => s.weight > 0);
  const sum = letters.reduce((a, [, s]) => a + s.weight, 0);
  const exact = letters.map(([l, s]) => [l, (s.weight * total) / sum] as const);
  const counts: Record<string, number> = {};
  for (const [l, x] of exact) counts[l] = Math.floor(x);
  let left = total - Object.values(counts).reduce((a, b) => a + b, 0);
  const byRest = [...exact].sort(
    (a, b) =>
      b[1] - Math.floor(b[1]) - (a[1] - Math.floor(a[1])) ||
      (a[0] < b[0] ? -1 : 1),
  );
  for (let i = 0; left > 0; i++, left--) counts[byRest[i % byRest.length][0]]++;
  const vowels = VOWELS[lang];
  const isV = (l: string) => vowels.includes(l);
  const count = (pred: (l: string) => boolean) =>
    Object.entries(counts).reduce((a, [l, n]) => a + (pred(l) ? n : 0), 0);
  // acerta a fração de vogais trocando a letra mais farta de um grupo pela mais rara do outro
  const move = (fromVowel: boolean) => {
    const from = Object.entries(counts)
      .filter(([l, n]) => isV(l) === fromVowel && n > 0)
      .sort((a, b) => b[1] - a[1])[0];
    const to = letters
      .filter(([l]) => isV(l) !== fromVowel)
      .sort((a, b) => b[1].weight - a[1].weight)
      .map(([l]) => l)
      .sort(
        (a, b) =>
          counts[a] / LETTERS[lang][a].weight -
          counts[b] / LETTERS[lang][b].weight,
      )[0];
    counts[from[0]]--;
    counts[to]++;
  };
  for (let guard = 0; guard < total; guard++) {
    const v = count(isV) / total;
    if (v < VOWEL_SHARE.min) move(false);
    else if (v > VOWEL_SHARE.max) move(true);
    else break;
  }
  for (const l of Object.keys(counts)) if (!counts[l]) delete counts[l];
  return counts;
}

export type ConfigProblem =
  | "players"
  | "board_size"
  | "rack_size"
  | "too_few_tiles"
  | "too_many_tiles"
  | "distribution"
  | "vowels"
  | "min_word"
  | "scoreless";

/**
 * Recusa configurações impossíveis antes de começar: peças que não dão para o centro e as mãos,
 * peças demais para o tabuleiro, composição que não fecha o total ou sem vogais para as mãos.
 */
export function validateConfig(c: BuilderConfig): ConfigProblem[] {
  const out: ConfigProblem[] = [];
  if (c.players !== 1 && c.players !== 2) out.push("players");
  if (
    !Number.isInteger(c.boardSize) ||
    c.boardSize < 5 ||
    c.boardSize > 15 ||
    c.boardSize % 2 === 0
  )
    out.push("board_size");
  if (!Number.isInteger(c.rackSize) || c.rackSize < 3 || c.rackSize > 9)
    out.push("rack_size");
  if (c.totalTiles < 1 + c.players * c.rackSize) out.push("too_few_tiles");
  if (c.totalTiles > Math.floor(c.boardSize * c.boardSize * MAX_BOARD_FILL))
    out.push("too_many_tiles");
  if (c.minWordLength < 2 || c.minWordLength > c.boardSize)
    out.push("min_word");
  if (c.maxScorelessTurns < 1) out.push("scoreless");
  if (!out.includes("too_few_tiles") && LETTERS[c.lang]) {
    const comp = composition(c.lang, c.totalTiles);
    const sum = Object.values(comp).reduce((a, b) => a + b, 0);
    if (sum !== c.totalTiles) out.push("distribution");
    const vowels = Object.entries(comp).reduce(
      (a, [l, n]) => a + (VOWELS[c.lang].includes(l) ? n : 0),
      0,
    );
    // centro (1 vogal) + ao menos 1 vogal por mão
    if (vowels < 1 + c.players * 2) out.push("vowels");
  } else if (!LETTERS[c.lang]) out.push("distribution");
  return out;
}

/** Recompensas por resultado (não por pontos), para partidas longas não renderem XP demais. */
export interface RewardRow {
  win: number;
  draw: number;
  loss: number;
}
export const BUILDER_REWARDS = {
  /** Duelo online contra pessoa: moedas e XP de liga (XP/min ≈ o do duelo clássico). */
  online: {
    coins: { win: 20, draw: 10, loss: 0 } as RewardRow,
    xp: {
      rapida: 60,
      normal: 120,
      avancada: 150,
      tutorial: 0,
      facil: 60,
    } as Record<PresetId, number>,
    xpDraw: 0.5,
    xpLoss: 0.2,
  },
  /** Aventura e Casual contra bot local: moedas modestas, nada de XP de liga. */
  offline: {
    coins: { win: 10, draw: 5, loss: 0 } as RewardRow,
    stars: { three: 1.5, two: 1.15 },
  },
  /** Baú da trilha do Construtor: a cada N fases concluídas. */
  chestEvery: 5,
  chestCoins: 60,
};

export const BOT_LEVELS: BotLevel[] = [
  "iniciante",
  "facil",
  "intermediario",
  "dificil",
  "especialista",
];
