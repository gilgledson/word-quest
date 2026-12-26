import { describe, expect, it } from "vitest";
import pt from "../data/levels.json";
import es from "../data/es/levels.json";
import en from "../data/en/levels.json";
import fr from "../data/fr/levels.json";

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
