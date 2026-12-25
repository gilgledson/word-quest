import { describe, expect, it } from "vitest";
import { levels } from "../data/catalog";
import {
  PuzzleEngine,
  positions,
  type PuzzleWord,
  type Session,
} from "../game/crossword-engine";
import {
  moveSuggestion,
  revealLimit,
  suggestionValid,
} from "../game/engine/moveSuggestion";
import { tutorialPick } from "../features/puzzle/tutorialPick";
import {
  ASSIST_MS_EXTRA,
  ASSIST_MS_FIRST,
  assistanceFor,
  ASSIST_HAND_UNTIL,
  nextAssistProgress,
  type AssistMode,
} from "../features/puzzle/assistanceConfig";

const len = (w: PuzzleWord) => positions(w).length;
/** Banco com exatamente estas letras (as peças saem da reserva). */
function hand(s: Session, letters: string[]) {
  const out = structuredClone(s);
  out.supply.push(...out.rack);
  out.rack = [];
  for (const l of letters) {
    const id = out.supply.find(
      (x) => !out.tiles[x].joker && out.tiles[x].letter === l,
    );
    if (!id) return undefined;
    out.supply = out.supply.filter((x) => x !== id);
    out.rack.push(id);
  }
  return out;
}

describe("moveSuggestion (motor)", () => {
  const puzzle = levels[0];
  const engine = new PuzzleEngine(puzzle);
  const base = engine.start("seed", "facil");
  const word = puzzle.words.find((w) => len(w) >= 3 && len(w) <= 4)!;
  const letters = positions(word).map((c) => c.letter);
  const s = hand(base, letters)!;

  it("sugere uma casa vazia com a peça certa do banco", () => {
    const sug = moveSuggestion(puzzle, s)!;
    expect(sug.kind).toBe("place");
    const w = puzzle.words.find((x) => x.id === sug.wordId)!;
    const cell = positions(w).find((c) => c.key === sug.cell)!;
    expect(s.tiles[sug.tile].letter).toBe(cell.letter);
    expect(s.rack).toContain(sug.tile);
    expect(suggestionValid(sug, s)).toBe(true);
  });

  it("igual ao tutorialPick quando não há limite", () => {
    for (const lv of levels.slice(0, 10)) {
      const e = new PuzzleEngine(lv);
      const st = e.start("x", "facil");
      const a = tutorialPick(lv, st);
      const b = moveSuggestion(lv, st, { revealed: null });
      expect(b && { wordId: b.wordId, cell: b.cell }).toEqual(a);
    }
  });

  it("o curinga não conta e banco vazio não sugere nada", () => {
    const empty = { ...s, rack: [] };
    expect(moveSuggestion(puzzle, empty)).toBeUndefined();
    const joker = structuredClone(s);
    for (const id of joker.rack) joker.tiles[id].joker = true;
    expect(moveSuggestion(puzzle, joker)).toBeUndefined();
  });

  it("limite de revelação: pula a palavra que já mostrou letra; sem outra, volta marcada como não revelável", () => {
    const first = moveSuggestion(puzzle, s)!;
    const revealed = new Map([[first.wordId, 9]]);
    const next = moveSuggestion(puzzle, s, { revealed })!;
    if (next.wordId === first.wordId) expect(next.revealable).toBe(false);
    else expect(next.revealable).toBe(true);
  });

  it("nunca entrega a última letra de uma palavra: limite menor que as casas vazias", () => {
    expect(revealLimit(4, 4)).toBe(1);
    expect(revealLimit(7, 5)).toBe(2);
    expect(revealLimit(7, 2)).toBe(1);
    expect(revealLimit(3, 1)).toBe(0);
  });

  it("prefere a palavra escolhida pelo jogador, se ela tiver jogada", () => {
    const other = puzzle.words.find(
      (w) =>
        w.id !== moveSuggestion(puzzle, s)!.wordId &&
        positions(w).some(
          (c) => !s.letters[c.key] && letters.includes(c.letter),
        ) &&
        len(w) - 1 > 0,
    );
    if (!other) return;
    const sug = moveSuggestion(puzzle, s, { prefer: other.id });
    if (sug?.revealable) expect(sug.wordId).toBe(other.id);
  });

  it("a sugestão deixa de valer quando a casa é preenchida ou a peça sai do banco", () => {
    const sug = moveSuggestion(puzzle, s)!;
    expect(
      suggestionValid(sug, {
        ...s,
        letters: { ...s.letters, [sug.cell]: "Z" },
      }),
    ).toBe(false);
    expect(
      suggestionValid(sug, {
        ...s,
        rack: s.rack.filter((x) => x !== sug.tile),
      }),
    ).toBe(false);
  });
});

describe("assistanceFor (faixas)", () => {
  const on = { auto: true, motion: true };
  const at = (
    n: number,
    extra: Partial<Parameters<typeof assistanceFor>[0]> = {},
  ) =>
    assistanceFor({
      mode: "campaign",
      puzzleNumber: n,
      firstTry: false,
      prefs: on,
      freeHint: false,
      ...extra,
    });
  it("intensidade cai com a fase", () => {
    expect(at(3)).toMatchObject({ tier: "1-5", steps: [1, 2, 3, 4] });
    expect(at(8)).toMatchObject({ tier: "6-10", steps: [1, 2, 3] });
    expect(at(15)).toMatchObject({ tier: "11-20", steps: [1, 2] });
    expect(at(30)).toMatchObject({ tier: "21-50", steps: [1] });
  });
  it("a mão só até a fase 3; nas fases 4 e 5 a ajuda para no brilho da peça e da casa", () => {
    expect(at(ASSIST_HAND_UNTIL)!.steps).toContain(4);
    expect(at(ASSIST_HAND_UNTIL + 1)).toMatchObject({
      tier: "1-5",
      steps: [1, 2, 3],
    });
    expect(at(5, { freeHint: true })!.steps).toEqual([1, 2, 3, 5]);
  });
  it("a etapa da Dica grátis só nas faixas iniciais e só quando ela é grátis", () => {
    expect(at(3, { freeHint: true })!.steps).toContain(5);
    expect(at(8, { freeHint: true })!.steps).toContain(5);
    expect(at(15, { freeHint: true })!.steps).not.toContain(5);
    expect(at(3)!.steps).not.toContain(5);
  });
  it("fase 1 antes da vitória: tempos curtos", () => {
    expect(at(1, { firstTry: true })!.times).toBe(ASSIST_MS_FIRST);
    expect(at(2, { firstTry: true })!.times).not.toBe(ASSIST_MS_FIRST);
  });
  it("online e Desafio do Dia desligados; Casual, Torre e Temas só com a pista e mais tarde", () => {
    for (const mode of ["online", "daily"] as AssistMode[])
      expect(at(3, { mode })).toBeUndefined();
    for (const mode of ["casual", "tower"] as AssistMode[])
      expect(at(3, { mode })).toMatchObject({
        tier: "extra",
        steps: [1],
        times: ASSIST_MS_EXTRA,
      });
  });
  it("sugestões desligadas → nada; animações de ajuda desligadas → sem a mão", () => {
    expect(at(3, { prefs: { auto: false, motion: true } })).toBeUndefined();
    expect(at(3, { prefs: { auto: true, motion: false } })!.steps).toEqual([
      1, 2, 3,
    ]);
  });
  it("ajuste por desempenho: mais leve, nunca mais forte que a fase nem além da 21–50", () => {
    expect(
      at(3, { progress: { shift: -1, quiet: 0, struggle: 0 } }),
    ).toMatchObject({
      tier: "6-10",
      phaseTier: "1-5",
    });
    expect(
      at(3, { progress: { shift: -9, quiet: 0, struggle: 0 } })!.tier,
    ).toBe("21-50");
    expect(
      at(30, { progress: { shift: 5, quiet: 0, struggle: 0 } })!.tier,
    ).toBe("21-50");
  });
});

describe("nextAssistProgress", () => {
  const zero = { shift: 0, quiet: 0, struggle: 0 };
  it("3 vitórias fáceis seguidas → uma faixa mais leve", () => {
    let p = zero;
    for (let i = 0; i < 3; i++)
      p = nextAssistProgress(p, { won: true, maxStep: 1, cap: 4, wrong: 0 });
    expect(p.shift).toBe(-1);
  });
  it("travou (teto 2 vezes seguidas, ou 3 erros) → mais forte de volta, até a faixa da fase", () => {
    let p = { shift: -2, quiet: 0, struggle: 0 };
    p = nextAssistProgress(p, { won: false, maxStep: 2, cap: 2, wrong: 0 });
    expect(p.shift).toBe(-2);
    p = nextAssistProgress(p, { won: true, maxStep: 2, cap: 2, wrong: 0 });
    expect(p.shift).toBe(-1);
    p = nextAssistProgress(p, { won: true, maxStep: 0, cap: 3, wrong: 3 });
    expect(p.shift).toBe(0);
    p = nextAssistProgress(p, { won: true, maxStep: 0, cap: 3, wrong: 4 });
    expect(p.shift).toBe(0);
  });
});
