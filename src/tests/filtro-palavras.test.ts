import fs from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error script em JS sem tipos
import * as filtro from "../../scripts/lib/filtro.mjs";

/**
 * Filtro de palavras impróprias (scripts/lib/filtro.mjs): nenhuma resposta, pista ou dica do conteúdo
 * do jogo pode bater nas listas bloqueadas.txt e pistas-proibidas.txt do idioma. Confere as fases,
 * as variantes, o Casual e o estoque da Torre (quando existir) nos três idiomas.
 */
type Word = { answer: string; clue?: string; dica?: string };
type Filter = {
  blocked: (w: string) => boolean;
  badTerms: (t: string) => string[];
  problems: (e: Word) => string[];
};
const LANGS = ["pt", "en", "es", "fr"] as const;
const dir = (lang: string) => (lang === "pt" ? "src/data" : `src/data/${lang}`);
const read = (file: string) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : undefined;

function publishedWords(lang: string): Word[] {
  const base = dir(lang);
  const levels: { words: Word[] }[] = read(`${base}/levels.json`) ?? [];
  const variants: Record<string, Word[][]> =
    read(`${base}/level-variants.json`) ?? {};
  const casual: { themes: { puzzles: { words: Word[] }[] }[] } = read(
    `${base}/casual.json`,
  ) ?? { themes: [] };
  const tower: Record<string, { words: Word[] }[]> =
    read(`${base}/tower.json`) ?? {};
  return [
    ...levels.flatMap((l) => l.words),
    ...Object.values(variants).flat(2),
    ...casual.themes.flatMap((t) => t.puzzles.flatMap((p) => p.words)),
    ...Object.values(tower).flatMap((grids) => grids.flatMap((g) => g.words)),
  ];
}

describe("filtro de palavras impróprias", () => {
  it.each(LANGS)(
    "conteúdo do jogo em %s sem palavra, pista ou dica imprópria",
    (lang) => {
      const words = publishedWords(lang);
      expect(words.length).toBeGreaterThan(1000);
      const f: Filter = filtro.loadFilter(lang);
      const problems = [...new Set(words.flatMap((w) => f.problems(w)))];
      expect(problems).toEqual([]);
    },
  );

  it.each(LANGS)(
    "listas de %s carregadas e separadas do evitar.txt",
    (lang) => {
      const f = filtro.loadFilter(lang) as Filter & { words: Set<string> };
      expect(f.words.size).toBeGreaterThan(20);
      const avoid: string[] = filtro.loadAvoid(lang);
      expect(avoid.filter((w) => f.words.has(w))).toEqual([]);
    },
  );

  it("pega palavra bloqueada sem acento e termo proibido na pista", () => {
    const pt: Filter = filtro.loadFilter("pt");
    expect(pt.blocked("Uísque")).toBe(true);
    expect(pt.blocked("ÁGUA")).toBe(false);
    expect(pt.problems({ answer: "GOLPE", clue: "Ato violento" })).toHaveLength(
      1,
    );
    // Falsos positivos conhecidos: BALA (doce), BOMBA (doce) e FACA (talher) continuam liberadas.
    for (const w of ["BALA", "BOMBA", "FACA", "ATAQUE"])
      expect(pt.blocked(w)).toBe(false);
    const es: Filter = filtro.loadFilter("es");
    expect(es.badTerms("Encuentro brusco y violento")).toEqual(["VIOLENTO"]);
  });

  it("espanhol neutro: regional fora do sorteio e, se já publicada, com dica", () => {
    const regional: string[] = filtro.loadRegional("es");
    expect(regional).toContain("ELOTE");
    expect(filtro.loadAvoid("es")).toEqual(expect.arrayContaining(regional));
    const ok: { word: string }[] = filtro.usableEntries(
      [
        { word: "ELOTE", clue: "Choclo" },
        { word: "MAIZ", clue: "Grano" },
      ],
      "es",
      { quiet: true },
    );
    expect(ok.map((e) => e.word)).toEqual(["MAIZ"]);
    // A dica nomeia a outra forma: palavra regional publicada sem dica é erro.
    const set = new Set(regional);
    const semDica = publishedWords("es")
      .filter((w) => set.has(w.answer) && !w.dica)
      .map((w) => w.answer);
    expect([...new Set(semDica)]).toEqual([]);
  });

  it("os geradores não sorteiam as palavras bloqueadas", () => {
    const valid = [
      { word: "CASA", clue: "Lar" },
      { word: "NUDEZ", clue: "Sem roupa" },
      { word: "TUFAO", clue: "Vento violento" },
      { word: "ORBE", clue: "Globo" },
    ];
    const ok: { word: string }[] = filtro.usableEntries(valid, "pt", {
      quiet: true,
    });
    expect(ok.map((e) => e.word)).toEqual(["CASA"]);
  });
});

// Na publicação (scripts/publish-content.mjs), confere também o arquivo que vai para o servidor.
const file = process.env.CONTENT_FILE;
const lang = process.env.CONTENT_LANG ?? "pt";
describe.skipIf(!file)("filtro no conteúdo a publicar", () => {
  it("sem palavra, pista ou dica imprópria", () => {
    const { catalog } = JSON.parse(fs.readFileSync(file!, "utf8")) as {
      catalog: {
        levels: { words: Word[] }[];
        variants: Record<string, Word[][]>;
        casual: { puzzles: { words: Word[] }[] }[];
      };
    };
    const words = [
      ...catalog.levels.flatMap((l) => l.words),
      ...Object.values(catalog.variants).flat(2),
      ...catalog.casual.flatMap((t) => t.puzzles.flatMap((p) => p.words)),
    ];
    const f: Filter = filtro.loadFilter(lang);
    expect([...new Set(words.flatMap((w) => f.problems(w)))]).toEqual([]);
  });
});
