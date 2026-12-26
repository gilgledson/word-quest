/**
 * Tutorial jogável do Construtor ("ensinar jogando"): saco, mãos e a jogada do rival roteirizados,
 * no tabuleiro 7×7 com 24 peças. O jogador pode jogar outra palavra válida: o roteiro só sugere.
 *  1. primeira palavra (CASA com o A do centro)   2. o rival liga AMOR no A
 *  3. casa especial (RATO passando pelo 2P)        4. o saco está acabando
 *  5. o saco esvazia e a partida termina (regra "bag_empty" só no tutorial)
 */
import { cellKey } from "../../game/builder/board";
import { letterPoints, makeConfig } from "../../game/builder/config";
import { createGame } from "../../game/builder/game";
import type { LocalBuilderGame } from "../../game/builder/progress";
import type { BuilderLang, Placement, Tile } from "../../game/builder/types";

interface Script {
  me: string;
  bot: string;
  bag: string;
  /** Palavra sugerida em cada vez do jogador: [letras novas, linha, coluna] (mid = 3). */
  first: [string, number, number][];
  botMove: [string, number, number][];
  second: [string, number, number][];
  premiums: Record<string, "2L" | "2P">;
  words: [string, string, string];
}

const PT_ES: Script = {
  me: "CSARTOE",
  bot: "MORELIU",
  bag: "AINESOLUE",
  first: [
    ["C", 3, 2],
    ["S", 3, 4],
    ["A", 3, 5],
  ],
  botMove: [
    ["M", 4, 3],
    ["O", 5, 3],
    ["R", 6, 3],
  ],
  second: [
    ["A", 6, 4],
    ["T", 6, 5],
    ["O", 6, 6],
  ],
  premiums: { [cellKey(6, 4)]: "2L", [cellKey(6, 5)]: "2P" },
  words: ["CASA", "AMOR", "RATO"],
};
const SCRIPTS: Record<BuilderLang, Script> = {
  pt: PT_ES,
  es: PT_ES,
  en: {
    me: "CTSEOIN",
    bot: "RMELIUD",
    bag: "ATLESORIE",
    first: [
      ["C", 3, 2],
      ["T", 3, 4],
      ["S", 3, 5],
    ],
    botMove: [
      ["R", 4, 3],
      ["M", 5, 3],
    ],
    second: [
      ["O", 5, 4],
      ["A", 5, 5],
      ["T", 5, 6],
    ],
    premiums: { [cellKey(5, 5)]: "2L", [cellKey(5, 6)]: "2P" },
    words: ["CATS", "ARM", "MOAT"],
  },
  // LAIT com o A do centro, o rival desce AVEC no A, e CIEL sai do C passando pelo 2L e pelo 2P.
  fr: {
    me: "LITEORS",
    bot: "VECMUNO",
    bag: "ILAESNTUE",
    first: [
      ["L", 3, 2],
      ["I", 3, 4],
      ["T", 3, 5],
    ],
    botMove: [
      ["V", 4, 3],
      ["E", 5, 3],
      ["C", 6, 3],
    ],
    second: [
      ["I", 6, 4],
      ["E", 6, 5],
      ["L", 6, 6],
    ],
    premiums: { [cellKey(6, 4)]: "2L", [cellKey(6, 5)]: "2P" },
    words: ["LAIT", "AVEC", "CIEL"],
  },
};

export const tutorialWords = (lang: BuilderLang) => SCRIPTS[lang].words;

export function tutorialGame(
  lang: BuilderLang,
  dictVersion: string,
): LocalBuilderGame {
  const sc = SCRIPTS[lang];
  const config = makeConfig("tutorial", {
    lang,
    endCondition: "bag_empty",
    difficulty: "iniciante",
  });
  const s = createGame(config, "tutorial", dictVersion);
  const letters = "A" + sc.me + sc.bot + sc.bag;
  const tiles: Tile[] = [...letters].map((letter, i) => ({
    id: `t${i}`,
    letter,
    points: letterPoints(lang, letter),
  }));
  s.board.tiles = { [cellKey(3, 3)]: tiles[0] };
  s.board.premiums = { ...sc.premiums };
  s.racks = [tiles.slice(1, 8), tiles.slice(8, 15)];
  s.bag = tiles.slice(15);
  return {
    kind: "tutorial",
    me: 0,
    opponent: "bolota",
    createdAt: Date.now(),
    state: s,
    tutorialStep: 1,
  };
}

/** Casas sugeridas para a vez atual do jogador (1ª ou 2ª jogada do roteiro). */
export function tutorialTarget(lang: BuilderLang, step: number): string[] {
  const sc = SCRIPTS[lang];
  const list = step <= 1 ? sc.first : step === 3 ? sc.second : [];
  return list.map(([, r, c]) => cellKey(r, c));
}

/** Jogada roteirizada do rival, com as peças que ele tem na mão (ou null se não der). */
export function tutorialBotMove(
  lang: BuilderLang,
  rack: Tile[],
): Placement[] | null {
  const pool = [...rack];
  const out: Placement[] = [];
  for (const [letter, row, col] of SCRIPTS[lang].botMove) {
    const i = pool.findIndex((t) => t.letter === letter);
    if (i < 0) return null;
    out.push({ tileId: pool[i].id, row, col });
    pool.splice(i, 1);
  }
  return out;
}

/** Palavra guiada da vez (como a das Palavras Cruzadas): as casas novas, com a letra de cada uma. */
export interface TutorialGuideWord {
  word: string;
  cells: { key: string; letter: string }[];
  /** Casa já no tabuleiro em que a palavra se apoia (o A do centro, depois a última do rival). */
  anchor: string;
}
export function tutorialGuide(
  lang: BuilderLang,
  step: number,
): TutorialGuideWord | null {
  const sc = SCRIPTS[lang];
  if (step > 1 && step !== 3) return null;
  const list = step <= 1 ? sc.first : sc.second;
  const [, ar, ac] = sc.botMove[sc.botMove.length - 1];
  return {
    word: step <= 1 ? sc.words[0] : sc.words[2],
    cells: list.map(([letter, r, c]) => ({ key: cellKey(r, c), letter })),
    anchor: step <= 1 ? cellKey(3, 3) : cellKey(ar, ac),
  };
}
