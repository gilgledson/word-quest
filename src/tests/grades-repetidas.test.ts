import { describe, expect, it } from "vitest";
import ptLevels from "../data/levels.json";
import ptVariants from "../data/level-variants.json";
import esLevels from "../data/es/levels.json";
import esVariants from "../data/es/level-variants.json";
import enLevels from "../data/en/levels.json";
import frLevels from "../data/fr/levels.json";
import enVariants from "../data/en/level-variants.json";
import frVariants from "../data/fr/level-variants.json";

/**
 * Grades repetidas na Aventura. A revanche e o reiniciar trocam para outra grade da mesma fase
 * (PuzzlePage, `replay`) justamente para o jogador não ver as mesmas palavras de novo.
 *
 * 26/12/2026: num teste com jogador (Games2Test), a fase 4 em espanhol reiniciou numa variante
 * IDÊNTICA à grade da fase 3, que ele tinha acabado de vencer. No conteúdo antigo havia 2 grades
 * assim em es (fase 2 v1 = fase 4; fase 4 v1 = fase 3) e 1 em en (fase 2 v1 = fase 1), e nenhum
 * teste olhava grades de fases diferentes. Aqui toda grade é comparada com todas as outras do idioma,
 * da mesma fase ou não.
 */

type Word = { answer: string };
type Level = { id: string; words: Word[] };
type Variants = Record<string, (Word[] | { words: Word[] })[]>;

/**
 * Fração máxima de palavras em comum entre duas grades (sobre a grade menor). Era 50%; desde a revisão
 * das variantes de 26/12/2026 o par mais parecido divide 39% (pt), então o limite é 40%.
 */
const MAX_SHARED = 0.4;

/**
 * Pares já publicados acima do limite, a trocar na próxima revisão de conteúdo. A lista não pode
 * crescer, e o teste falha se um par daqui deixar de ser repetido (para ele sair da lista).
 */
const KNOWN: Record<string, string[]> = {
  pt: [],
  es: [],
  en: [],
  fr: [],
};

type Grid = { name: string; words: Set<string> };

function grids(levels: Level[], variants: Variants): Grid[] {
  const set = (words: Word[]) =>
    new Set(words.map((w) => w.answer.toUpperCase()));
  return [
    ...levels.map((l) => ({ name: `${l.id} v0`, words: set(l.words) })),
    ...Object.entries(variants).flatMap(([id, list]) =>
      list.map((g, i) => ({
        name: `${id} v${i + 1}`,
        words: set(Array.isArray(g) ? g : g.words),
      })),
    ),
  ];
}

/** Pares de grades iguais ou com mais de MAX_SHARED das palavras em comum. */
function repeated(list: Grid[]) {
  const identical: string[] = [];
  const similar: string[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      const shared = [...a.words].filter((w) => b.words.has(w)).length;
      const pair = [a.name, b.name].sort().join(" ~ ");
      if (shared === a.words.size && shared === b.words.size)
        identical.push(pair);
      else if (shared / Math.min(a.words.size, b.words.size) > MAX_SHARED)
        similar.push(pair);
    }
  return { identical, similar };
}

describe.each([
  ["pt", ptLevels, ptVariants],
  ["es", esLevels, esVariants],
  ["en", enLevels, enVariants],
  ["fr", frLevels, frVariants],
] as [string, Level[], Variants][])(
  "grades repetidas na Aventura (%s)",
  (lang, levels, variants) => {
    const { identical, similar } = repeated(grids(levels, variants));

    it("nenhuma grade é igual a outra (fase ou variante)", () => {
      expect(identical).toEqual([]);
    });

    it(`duas grades dividem no máximo ${MAX_SHARED * 100}% das palavras`, () => {
      expect(similar.sort()).toEqual([...KNOWN[lang]].sort());
    });
  },
);

it("o teste pega a grade repetida do conteúdo antigo em espanhol", () => {
  const fase3 = [{ answer: "ATAJO" }, { answer: "LEON" }, { answer: "ERROR" }];
  const fase4 = [{ answer: "SELLO" }, { answer: "OJALA" }, { answer: "ERA" }];
  const { identical, similar } = repeated(
    grids(
      [
        { id: "aldea-3", words: fase3 },
        { id: "aldea-4", words: fase4 },
      ],
      {
        "aldea-4": [fase3],
        "aldea-5": [[...fase4.slice(0, 2), { answer: "MAR" }]],
      },
    ),
  );
  expect(identical).toEqual(["aldea-3 v0 ~ aldea-4 v1"]);
  expect(similar).toEqual(["aldea-4 v0 ~ aldea-5 v1"]);
});
