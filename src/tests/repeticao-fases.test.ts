import { describe, expect, it } from "vitest";
import pt from "../data/levels.json";
import es from "../data/es/levels.json";
import en from "../data/en/levels.json";
import fr from "../data/fr/levels.json";
import ptVariants from "../data/level-variants.json";
import esVariants from "../data/es/level-variants.json";
import enVariants from "../data/en/level-variants.json";
import frVariants from "../data/fr/level-variants.json";

/**
 * Repetição de palavras na Aventura (as 50 fases de cada idioma). Mesma regra do gerador
 * (`generate-levels.mjs --gap 3 --max-uses 5 --max-long 3`): a palavra só volta 3 fases depois (a da
 * fase 10 pode voltar na 13) e aparece em no máximo 5 das 50 fases (3, se tiver 4 letras ou mais).
 */
const GAP = 3;
const MAX_USES = 5;
const MAX_LONG = 3;

type Level = { id: string; number: number; words: { answer: string }[] };

function usage(levels: Level[]) {
  const at = new Map<string, Level[]>();
  for (const l of levels)
    for (const w of new Set(l.words.map((x) => x.answer.toUpperCase())))
      at.set(w, [...(at.get(w) ?? []), l]);
  return at;
}

describe.each([
  ["pt", pt],
  ["es", es],
  ["en", en],
  ["fr", fr],
] as [string, Level[]][])(
  "repetição de palavras na Aventura (%s)",
  (_, levels) => {
    const at = usage(levels);

    it(`a mesma palavra não volta antes de ${GAP} fases`, () => {
      const close: string[] = [];
      for (const [w, list] of at) {
        const sorted = [...list].sort((a, b) => a.number - b.number);
        for (let i = 1; i < sorted.length; i++)
          if (sorted[i].number - sorted[i - 1].number < GAP)
            close.push(`${w}: ${sorted[i - 1].id} e ${sorted[i].id}`);
      }
      expect(close).toEqual([]);
    });

    it(`nenhuma palavra em mais de ${MAX_USES} fases`, () => {
      const many = [...at]
        .filter(([, list]) => list.length > MAX_USES)
        .map(([w, list]) => `${w}: ${list.length} fases`);
      expect(many).toEqual([]);
    });

    it(`nenhuma palavra de 4 letras ou mais em mais de ${MAX_LONG} fases`, () => {
      const many = [...at]
        .filter(([w, list]) => w.length >= 4 && list.length > MAX_LONG)
        .map(([w, list]) => `${w}: ${list.map((l) => l.id).join(", ")}`);
      expect(many).toEqual([]);
    });
  },
);

/**
 * A mesma regra para as palavras longas olhando TODAS as grades: as variantes são a revanche, o
 * reiniciar e o desafio diário, e o jogador que reinicia uma fase não pode cair nas palavras que acabou
 * de ver (26/12/2026). Uma palavra de 4 letras ou mais:
 * - aparece em no máximo MAX_LONG_ALL fases, contando as variantes;
 * - não se repete em duas grades a menos de GAP fases, nem em duas grades da mesma fase.
 * As curtas (2 e 3 letras) são as de ligação da grade: entram em no máximo MAX_SHORT_ALL fases.
 */
const MAX_LONG_ALL = 4;
const MAX_SHORT_ALL = 14;

type Grid = { name: string; n: number; words: Set<string> };
type Variants = Record<string, { answer: string }[][]>;

function allGrids(levels: Level[], variants: Variants): Grid[] {
  const num = Object.fromEntries(levels.map((l) => [l.id, l.number]));
  const set = (ws: { answer: string }[]) =>
    new Set(ws.map((w) => w.answer.toUpperCase()));
  return [
    ...levels.map((l) => ({
      name: `${l.id} v0`,
      n: l.number,
      words: set(l.words),
    })),
    ...Object.entries(variants).flatMap(([id, list]) =>
      list.map((g, i) => ({
        name: `${id} v${i + 1}`,
        n: num[id],
        words: set(g),
      })),
    ),
  ];
}

describe.each([
  ["pt", pt, ptVariants],
  ["es", es, esVariants],
  ["en", en, enVariants],
  ["fr", fr, frVariants],
] as [string, Level[], Variants][])(
  "repetição de palavras com as variantes (%s)",
  (_, levels, variants) => {
    const grids = allGrids(levels, variants);
    const at = new Map<string, Grid[]>();
    for (const g of grids)
      for (const w of g.words) at.set(w, [...(at.get(w) ?? []), g]);
    const phases = (list: Grid[]) => new Set(list.map((g) => g.n)).size;

    it(`palavra de 4 letras ou mais não volta antes de ${GAP} fases, nem na mesma fase`, () => {
      const close: string[] = [];
      for (const [w, list] of at) {
        if (w.length < 4) continue;
        for (let i = 0; i < list.length; i++)
          for (let j = i + 1; j < list.length; j++)
            if (Math.abs(list[i].n - list[j].n) < GAP)
              close.push(`${w}: ${list[i].name} e ${list[j].name}`);
      }
      expect(close).toEqual([]);
    });

    it(`palavra de 4 letras ou mais em no máximo ${MAX_LONG_ALL} fases`, () => {
      const many = [...at]
        .filter(([w, list]) => w.length >= 4 && phases(list) > MAX_LONG_ALL)
        .map(([w, list]) => `${w}: ${phases(list)} fases`);
      expect(many).toEqual([]);
    });

    it(`palavra curta em no máximo ${MAX_SHORT_ALL} fases`, () => {
      const many = [...at]
        .filter(([w, list]) => w.length < 4 && phases(list) > MAX_SHORT_ALL)
        .map(([w, list]) => `${w}: ${phases(list)} fases`);
      expect(many).toEqual([]);
    });
  },
);
