import { act, renderHook } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  stuckInitial,
  stuckReducer,
  useStuckHelp,
  type StuckStep,
} from "../features/puzzle/useStuckHelp";
import {
  ASSIST_MS,
  ASSIST_MS_FIRST,
} from "../features/puzzle/assistanceConfig";

const ALL: StuckStep[] = [1, 2, 3, 4, 5];

describe("máquina da assistência (stuckReducer)", () => {
  const at = (ms: number, steps = ALL, s = stuckInitial, times = ASSIST_MS) =>
    stuckReducer(s, { type: "at", elapsed: ms, steps, times });
  it("etapas em 10, 18, 26, 35 e 45 s", () => {
    expect(at(9_999).step).toBe(0);
    expect(at(10_000).step).toBe(1);
    expect(at(18_000).step).toBe(2);
    expect(at(26_000).step).toBe(3);
    expect(at(35_000).step).toBe(4);
    expect(at(45_000).step).toBe(5);
  });
  it("fase 1: as mesmas etapas, bem mais cedo", () => {
    expect(
      at(ASSIST_MS_FIRST[4], ALL, stuckInitial, ASSIST_MS_FIRST).step,
    ).toBe(4);
    for (const k of [1, 2, 3, 4, 5] as const)
      expect(ASSIST_MS_FIRST[k]).toBeLessThan(ASSIST_MS[k]);
    // Nem na fase 1 a ajuda aparece antes de alguns segundos de pensar.
    expect(ASSIST_MS_FIRST[1]).toBeGreaterThanOrEqual(8_000);
  });
  it("só as etapas da faixa (pula as que faltam)", () => {
    expect(at(60_000, [1]).step).toBe(1);
    expect(at(60_000, [1, 2, 3, 5]).step).toBe(5);
    expect(at(ASSIST_MS[4] + 1_000, [1, 2, 3, 5]).step).toBe(3);
  });
  it("2 letras erradas pulam para a letra e a casa, nunca acima do teto, e nunca regridem", () => {
    let s = at(ASSIST_MS[1] + 1_000);
    s = stuckReducer(s, { type: "wrongLetter", steps: ALL });
    expect(s.step).toBe(1);
    s = stuckReducer(s, { type: "wrongLetter", steps: ALL });
    expect(s).toMatchObject({ step: 3, reason: "wrong_letters" });
    s = at(ASSIST_MS[1] + 1_500, ALL, s);
    expect(s.step).toBe(3);
    let low = stuckReducer(stuckInitial, { type: "wrongLetter", steps: [1] });
    low = stuckReducer(low, { type: "wrongLetter", steps: [1] });
    expect(low.step).toBe(1);
    let mid = stuckReducer(stuckInitial, {
      type: "wrongLetter",
      steps: [1, 2, 5],
    });
    mid = stuckReducer(mid, { type: "wrongLetter", steps: [1, 2, 5] });
    expect(mid.step).toBe(2);
  });
  it("interagir apaga a ajuda mas guarda os erros; reset zera tudo", () => {
    let s = stuckReducer(at(16_000), { type: "wrongLetter", steps: ALL });
    s = stuckReducer(s, { type: "interact" });
    expect(s).toMatchObject({ step: 0, elapsed: 0, wrong: 1 });
    s = stuckReducer(s, { type: "wrongLetter", steps: ALL });
    expect(s.step).toBe(3);
    expect(stuckReducer(s, { type: "reset" })).toBe(stuckInitial);
  });
});

type Props = {
  active: boolean;
  letters: Record<string, string>;
  resetKey: string;
  softKey?: string;
  steps: StuckStep[];
  canAdvance?: () => boolean;
};
const cells = [
  { key: "0-0", letter: "S" },
  { key: "0-1", letter: "O" },
  { key: "0-2", letter: "L" },
];

function setup(
  initial: Partial<Props> = {},
  wrapper?: (p: { children: ReactNode }) => ReactNode,
) {
  const onStep = vi.fn();
  const activeRef = { current: initial.active ?? true };
  const props: Props = {
    active: true,
    letters: {},
    resetKey: "a",
    steps: ALL,
    ...initial,
  };
  const hook = renderHook(
    (p: Props) => {
      activeRef.current = p.active;
      return useStuckHelp({
        enabled: true,
        activeRef,
        steps: p.steps,
        resetKey: p.resetKey,
        softKey: p.softKey,
        letters: p.letters,
        cells,
        canAdvance: p.canAdvance,
        onStep,
      });
    },
    { initialProps: props, wrapper },
  );
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  return { ...hook, onStep, props, advance };
}

describe("assistência quando trava (useStuckHelp)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("parado: as 5 etapas, avisando cada uma uma vez", () => {
    const { result, advance, onStep } = setup();
    advance(ASSIST_MS[1]);
    expect(result.current.step).toBe(1);
    advance(ASSIST_MS[3] - ASSIST_MS[1]);
    expect(result.current.step).toBe(3);
    advance(ASSIST_MS[5] - ASSIST_MS[3]);
    expect(result.current.step).toBe(5);
    advance(10_000);
    expect(onStep.mock.calls.map((c) => c[0])).toEqual([1, 2, 3, 4, 5]);
  });

  it("o relógio para fora da vez do jogador (rival, janela, vídeo)", () => {
    const { result, advance, rerender, props } = setup();
    advance(ASSIST_MS[1] - 1_000);
    rerender({ ...props, active: false });
    advance(60_000);
    expect(result.current.step).toBe(0);
    rerender({ ...props, active: true });
    advance(1_000);
    expect(result.current.step).toBe(1);
  });

  it("o relógio para com o app em segundo plano", () => {
    const { result, advance } = setup();
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    advance(60_000);
    expect(result.current.step).toBe(0);
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    advance(ASSIST_MS[1]);
    expect(result.current.step).toBe(1);
  });

  it("pouco tempo de vez sobrando: nenhuma etapa nova aparece", () => {
    let ok = true;
    const { result, advance } = setup({ canAdvance: () => ok });
    advance(ASSIST_MS[1]);
    expect(result.current.step).toBe(1);
    ok = false;
    advance(30_000);
    expect(result.current.step).toBe(1);
  });

  it("letra certa zera a ajuda; trocar de palavra também", () => {
    const { result, advance, rerender, props } = setup();
    advance(ASSIST_MS[2] + 1_000);
    expect(result.current.step).toBe(2);
    rerender({ ...props, letters: { "0-0": "S" } });
    expect(result.current.step).toBe(0);
    advance(11_000);
    rerender({ ...props, letters: { "0-0": "S" }, resetKey: "b" });
    expect(result.current.step).toBe(0);
  });

  it("tocar numa peça apaga a ajuda e recomeça, mas guarda o erro", () => {
    const { result, advance, rerender, props } = setup();
    rerender({ ...props, letters: { "0-0": "X" } });
    advance(ASSIST_MS[3] + 1_000);
    expect(result.current.step).toBe(3);
    act(() => result.current.interact());
    expect(result.current).toMatchObject({ step: 0, wrong: 1 });
    rerender({ ...props, letters: { "0-0": "X", "0-1": "Y" } });
    expect(result.current.step).toBe(3);
  });

  it("sugestão nova recomeça a contagem e guarda os erros", () => {
    const { result, advance, rerender, props } = setup({ softKey: "s1" });
    rerender({ ...props, softKey: "s1", letters: { "0-0": "X" } });
    advance(11_000);
    rerender({ ...props, softKey: "s2", letters: { "0-0": "X" } });
    expect(result.current).toMatchObject({ step: 0, wrong: 1 });
  });

  it("2 letras erradas que ficam pulam para a letra e a casa", () => {
    const { result, rerender, props, onStep } = setup();
    rerender({ ...props, letters: { "0-0": "O" } }); // O na casa do S: errada
    expect(result.current.step).toBe(0);
    rerender({ ...props, letters: { "0-0": "O", "0-1": "X" } });
    expect(result.current.step).toBe(3);
    expect(onStep.mock.calls.map((c) => c.join(":"))).toEqual([
      "1:wrong_letters",
      "2:wrong_letters",
      "3:wrong_letters",
    ]);
  });

  it("tirar uma letra ou um novo render não contam como erro; arrastar conta uma vez", () => {
    const { result, rerender, props } = setup();
    const one = { "0-0": "X" };
    rerender({ ...props, letters: one });
    rerender({ ...props, letters: one });
    rerender({ ...props, letters: {} });
    rerender({ ...props, letters: { "0-2": "X" } });
    expect(result.current.step).toBe(3);
    const { result: r2, rerender: re2, props: p2 } = setup();
    const a = { "0-0": "X" };
    re2({ ...p2, letters: a });
    re2({ ...p2, letters: a });
    re2({ ...p2, letters: {} });
    expect(r2.current.step).toBe(0);
  });

  it("letras postas fora da vez do jogador (jogada do rival) não contam", () => {
    const { result, rerender, props } = setup();
    rerender({ ...props, active: false, letters: { "0-0": "X", "0-1": "Y" } });
    rerender({ ...props, active: true, letters: { "0-0": "X", "0-1": "Y" } });
    expect(result.current.step).toBe(0);
  });

  it("faixa só com a pista: nem 2 erros passam do destaque", () => {
    const { result, advance, rerender, props } = setup({ steps: [1] });
    advance(60_000);
    expect(result.current.step).toBe(1);
    rerender({ ...props, steps: [1], letters: { "0-0": "X", "0-1": "Y" } });
    expect(result.current.step).toBe(1);
  });

  it("ao desmontar, o relógio é limpo", () => {
    const { unmount } = setup();
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("no StrictMode não duplica relógio nem avisos", () => {
    const { result, advance, onStep } = setup({}, ({ children }) => (
      <StrictMode>{children}</StrictMode>
    ));
    expect(vi.getTimerCount()).toBe(1);
    advance(ASSIST_MS[2]);
    expect(result.current.step).toBe(2);
    expect(onStep.mock.calls.map((c) => c[0])).toEqual([1, 2]);
  });
});
