import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { levels } from "../data/catalog";
import {
  PuzzleEngine,
  positions,
  type PuzzleWord,
  type Session,
} from "../game/crossword-engine";
import { lastResort, starterRank } from "../game/engine/starterRank";
import { tutorialPick } from "../features/puzzle/tutorialPick";

const short = (s: Session): Session => ({
  ...s,
  versus: { ...s.versus, rounds: 6 },
});
const len = (w: PuzzleWord) => positions(w).length;

/** Banco com exatamente as letras das palavras dadas (as peças saem da reserva; nada é criado). */
function handFor(engine: PuzzleEngine, s: Session, words: PuzzleWord[]) {
  const out = structuredClone(s);
  out.supply.push(...out.rack);
  out.rack = [];
  for (const w of words)
    for (const c of positions(w)) {
      const id = out.supply.find(
        (x) => !out.tiles[x].joker && out.tiles[x].letter === c.letter,
      );
      if (!id) return undefined;
      out.supply = out.supply.filter((x) => x !== id);
      out.rack.push(id);
    }
  return out.rack.length <= 5 ? out : undefined;
}

describe("prioridade da 1ª palavra livre (starterRank)", () => {
  it("3–4 letras antes de 5 meio montada, antes do resto, e 2 letras por último", () => {
    const order = [
      starterRank(4, 4),
      starterRank(3, 3),
      starterRank(5, 3),
      starterRank(6, 5),
      starterRank(2, 2),
    ].map((r) => r[0]);
    expect(order).toEqual([1, 1, 2, 3, 4]);
    expect(starterRank(5, 5)[0]).toBe(3);
    expect(lastResort(starterRank(2, 2))).toBe(true);
    expect(lastResort(starterRank(3, 3))).toBe(false);
  });

  it("no mesmo nível, fechar com uma letra só vem depois, e então menos casas vazias", () => {
    const a = starterRank(4, 1);
    const b = starterRank(4, 3);
    const c = starterRank(4, 2);
    expect([a, b, c].sort((x, y) => (x < y ? -1 : 1)).map((r) => r[2])).toEqual(
      [2, 3, 1],
    );
  });
});

describe("1ª palavra livre no duelo fácil", () => {
  // Fases com uma palavra de 2 letras e outra de 3–4 que cabem juntas num banco de 5.
  const cases = levels.slice(0, 20).flatMap((puzzle) => {
    const engine = new PuzzleEngine(puzzle);
    const s = short(engine.start("seed", "facil"));
    const two = puzzle.words.filter((w) => len(w) === 2);
    const mid = puzzle.words.filter((w) => len(w) >= 3 && len(w) <= 4);
    for (const t of two)
      for (const m of mid) {
        // Sem casas em comum, para as duas fecharem com o mesmo banco.
        const tk = positions(t).map((c) => c.key);
        if (positions(m).some((c) => tk.includes(c.key))) continue;
        const both = handFor(engine, s, [t, m]);
        if (both) return [{ puzzle, engine, s, two: t, mid: m, both }];
      }
    return [];
  });

  it("há fases para testar", () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it("com uma de 2 e uma de 3–4 letras fechando, a pista escolhida é a de 3–4", () => {
    for (const { puzzle, engine, both, two, mid } of cases) {
      expect(engine.rack.completes(both, two)).toBe(true);
      expect(engine.rack.completes(both, mid)).toBe(true);
      const pick = tutorialPick(puzzle, both)!;
      const picked = puzzle.words.find((w) => w.id === pick.wordId)!;
      expect(len(picked)).toBeGreaterThanOrEqual(3);
      expect(engine.rack.completes(both, picked)).toBe(true);
      // O motor também não mexe: já fecha uma palavra boa.
      expect(engine.rack.keepCompletable(both)).toBe(both);
    }
  });

  it("se o banco só fecha uma de 2 letras, o motor dá uma melhor, e a tela concorda", () => {
    for (const { puzzle, engine, s, two } of cases) {
      const onlyTwo = handFor(engine, s, [two])!;
      const closing = puzzle.words.filter((w) =>
        engine.rack.completes(onlyTwo, w),
      );
      expect(closing.every((w) => len(w) <= 2)).toBe(true);
      const fixed = engine.rack.keepCompletable(onlyTwo);
      expect(fixed).not.toBe(onlyTwo);
      const good = puzzle.words.filter(
        (w) => len(w) > 2 && engine.rack.completes(fixed, w),
      );
      expect(good.length).toBeGreaterThan(0);
      // Nenhuma peça criada nem perdida.
      const ids = (x: Session) => [...x.rack, ...x.botRack, ...x.supply].sort();
      expect(ids(fixed)).toEqual(ids(onlyTwo));
      // A tela escolhe uma palavra que o banco fecha, e não a de 2 letras.
      const pick = tutorialPick(puzzle, fixed)!;
      const picked = puzzle.words.find((w) => w.id === pick.wordId)!;
      expect(engine.rack.completes(fixed, picked)).toBe(true);
      expect(len(picked)).toBeGreaterThan(2);
    }
  });

  it("sem palavra melhor possível, o banco fica como está", () => {
    const { engine, s, two } = cases[0];
    const onlyTwo = handFor(engine, s, [two])!;
    // Reserva sem peças: não há como dar outra palavra.
    const empty = { ...onlyTwo, supply: [] };
    expect(engine.rack.keepCompletable(empty)).toBe(empty);
  });
});

describe("arquitetura", () => {
  it("o motor do jogo (src/game) não importa nada das telas (src/features)", () => {
    const root = join(__dirname, "..", "game");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f)) files.push(p);
      }
    };
    walk(root);
    const bad = files.filter((f) =>
      /from\s+["'][^"']*features\//.test(readFileSync(f, "utf8")),
    );
    expect(bad).toEqual([]);
  });
});
