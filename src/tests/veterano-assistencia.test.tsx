import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PuzzlePage } from "../features/PuzzlePage";
import { levels } from "../data/catalog";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import {
  ASSIST_MS_FIRST,
  assistanceFor,
  nextAssistProgress,
  normalizeAssistStart,
} from "../features/puzzle/assistanceConfig";

const track = vi.fn();
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return { ...mod, track: (...a: unknown[]) => track(...a) };
});
const load = vi.fn();
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: {
      load: (...a: unknown[]) => load(...a),
      save: vi.fn().mockResolvedValue(undefined),
    },
  };
});

const stars = (n: number) =>
  Object.fromEntries(levels.slice(0, n).map((l) => [l.id, 3]));
beforeEach(() => track.mockClear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("regra do veterano (migração única)", () => {
  it("jogador novo: grava 0 vitórias e segue a curva normal", () => {
    const p = normalizeAssistStart({ stars: {} }, 1);
    expect(p.assistStart).toEqual({ wins: 0, veteran: false, at: 1 });
    expect(p.assist).toBeUndefined();
    expect(p.mastery).toBeUndefined();
  });
  it("1 ou 2 vitórias: veterano (recebe o aviso), mas ajuda da fase", () => {
    const p = normalizeAssistStart({ stars: stars(2) });
    expect(p.assistStart).toMatchObject({ wins: 2, veteran: true });
    expect(p.assist).toBeUndefined();
  });
  it("3 a 9 vitórias: no máximo uma peça, sem mão", () => {
    const p = normalizeAssistStart({ stars: stars(5) });
    expect(p.assist).toEqual({ shift: -2, quiet: 0, struggle: 0 });
    expect(p.mastery).toMatchObject({
      recommended: "light",
      handRetired: true,
    });
  });
  it("10 vitórias ou mais: só a pista", () => {
    const p = normalizeAssistStart({ stars: stars(12) });
    expect(p.assist?.shift).toBe(-3);
    expect(p.mastery?.recommended).toBe("minimal");
  });
  it("depois de gravado não muda; ajuste já existente não é sobrescrito", () => {
    const once = normalizeAssistStart({ stars: {} });
    const later = { ...once, stars: stars(20) };
    // Já carimbado: devolve o mesmo objeto (ganhar fases depois não o torna "veterano").
    expect(normalizeAssistStart(later)).toBe(later);
    const kept = normalizeAssistStart({
      stars: stars(12),
      assist: { shift: -1, quiet: 2, struggle: 0 },
    });
    expect(kept.assist).toEqual({ shift: -1, quiet: 2, struggle: 0 });
  });
  it("o ponto de partida vale na v3 e volta para a faixa da fase quando ele trava", () => {
    const steps = (shift: number) =>
      assistanceFor({
        mode: "campaign",
        puzzleNumber: 2,
        firstTry: false,
        prefs: { auto: true, motion: true },
        progress: { shift, quiet: 0, struggle: 0 },
        freeHint: true,
      })!.steps;
    expect(steps(-3)).toEqual([1]);
    expect(steps(-2)).toEqual([1, 2]);
    expect(steps(0)).toEqual([1, 2, 3, 4, 5]);
    // Errou 3 letras ou mais: uma faixa mais forte de volta.
    const back = nextAssistProgress(
      { shift: -3, quiet: 0, struggle: 0 },
      { won: false, maxStep: 1, cap: 1, wrong: 3 },
    );
    expect(back.shift).toBe(-2);
  });
  it("na carga do jogador salvo a migração acontece", async () => {
    load.mockResolvedValueOnce({ ...initialPlayer, stars: stars(11) });
    await usePlayer.getState().hydrate();
    const p = usePlayer.getState().player;
    expect(p.assistStart).toMatchObject({ wins: 11, veteran: true });
    expect(p.assist?.shift).toBe(-3);
  });
});

describe("aviso único das sugestões automáticas", () => {
  const level = levels[0];
  function open(extra: Partial<Player>) {
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        tutorialDone: false,
        tourDone: true,
        tipsSeen: ["palavra", "inicio", "duelo", "pista", "trocar"],
        starterHintsUsed: 0,
        ...extra,
      },
      ready: true,
    });
    render(
      <MemoryRouter initialEntries={[`/play/${level.id}`]}>
        <Routes>
          <Route path="/play/:id" element={<PuzzlePage />} />
        </Routes>
      </MemoryRouter>,
    );
  }
  const notice = /Sugestões automáticas ligadas/;

  it("veterano: aparece na primeira ajuda, uma vez só", () => {
    vi.useFakeTimers();
    open({ assistStart: { wins: 2, veteran: true, at: 0 } });
    expect(screen.queryByText(notice)).toBeNull();
    act(() => void vi.advanceTimersByTime(ASSIST_MS_FIRST[1] + 600));
    expect(screen.getByText(notice)).toBeTruthy();
    expect(usePlayer.getState().player.assistNoticeSeen).toBe(true);
    expect(
      track.mock.calls.filter((c) => c[0] === "assist_notice_shown"),
    ).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(30_000));
    expect(
      track.mock.calls.filter((c) => c[0] === "assist_notice_shown"),
    ).toHaveLength(1);
  });

  it("jogador novo não vê o aviso", () => {
    vi.useFakeTimers();
    open({ assistStart: { wins: 0, veteran: false, at: 0 } });
    act(() => void vi.advanceTimersByTime(30_000));
    expect(screen.queryByText(notice)).toBeNull();
    expect(
      track.mock.calls.filter((c) => c[0] === "assist_notice_shown"),
    ).toHaveLength(0);
  });
});
