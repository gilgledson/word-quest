import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PuzzlePage } from "../features/PuzzlePage";
import { SKIP_DELAY_MS } from "../features/puzzle/TutorialCoach";
import { FREE_GUIDE_IDLE_MS } from "../features/puzzle/assistanceConfig";
import { useAssistSuggestion } from "../features/puzzle/useAssistSuggestion";
import { levels } from "../data/catalog";
import { PuzzleEngine, type Session } from "../game/crossword-engine";
import { moveSuggestion } from "../game/engine/moveSuggestion";
import { playgamaEvents } from "../services/playgamaEvents";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});
type JoyProps = { run: boolean; steps: { target: string }[] };
const jokerTour = () =>
  [...((globalThis as { __joyride?: JoyProps[] }).__joyride ?? [])]
    .reverse()
    .find((p) => p.steps[0].target === ".letter-bank button.joker");
beforeEach(() => {
  tracked.length = 0;
  (globalThis as { __joyride?: JoyProps[] }).__joyride = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/**
 * A fase 1 como o novato a abre (sem `?vs=`): rival fácil, que é o que faz dela o primeiro duelo
 * curto (`easyDuel`). Com `?vs=medio`, como nos outros testes do tutorial, não há guia livre.
 */
function open(patch: Partial<Player> = {}, path = "/play/vila-1") {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), ...patch },
    ready: true,
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/play/:id" element={<PuzzlePage />} />
      </Routes>
    </MemoryRouter>,
  );
}
const player = () => usePlayer.getState().player;
const key = () => Object.keys(player().sessions)[0];
const session = () => player().sessions[key()];
const coach = () => document.querySelector<HTMLElement>(".coach");
const patchSession = (fn: (s: Session) => Session) =>
  act(() =>
    usePlayer.setState((st) => ({
      player: {
        ...st.player,
        sessions: {
          ...st.player.sessions,
          [key()]: fn(st.player.sessions[key()]),
        },
      },
    })),
  );
/** Toca as letras que o guia pede e confirma (serve para as guiadas e para o guia livre). */
const playGuided = () => {
  for (let i = 0; i < 6; i++) {
    if (coach()?.getAttribute("data-step") === "confirm") break;
    const next = document
      .querySelector(".coach-progress strong")
      ?.textContent?.trim();
    const tiles = screen
      .queryAllByRole("button", { name: /^Inserir letra/ })
      .filter((b) => !next || b.textContent?.trim() === next);
    if (!tiles.length) break;
    fireEvent.click(tiles[0]);
  }
  fireEvent.click(screen.getByRole("button", { name: /^Confirmar/ }));
};
/** O rival terminou a jogada: a vez volta ao jogador. */
const backToPlayer = () =>
  patchSession((s) => ({
    ...s,
    versus: { ...s.versus, turn: "p", rngCount: s.versus.rngCount + 1 },
  }));
/**
 * A palavra guiada do tutorial (uma só desde 24/12/2026), a vez de volta e o "Entendi" da nota da sua
 * vez: o tutorial acaba. O guia livre espera o jogador ficar parado FREE_GUIDE_IDLE_MS.
 */
const toThirdMove = (wait = true) => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  open();
  playGuided();
  backToPlayer();
  const ok = screen.queryByRole("button", { name: "Entendi" });
  if (ok) fireEvent.click(ok);
  expect(player().tutorialDone).toBe(true);
  expect(coach()).toBeNull();
  if (wait)
    act(() => {
      vi.advanceTimersByTime(FREE_GUIDE_IDLE_MS);
    });
};

describe("guia livre no resto do primeiro duelo da fase 1", () => {
  it("na 3ª jogada o balão segue com a charada resolvida, sem escurecer nem barrar toques", () => {
    toThirdMove();
    expect(coach()?.getAttribute("data-free")).toBe("true");
    expect(document.querySelector(".coach-dim")).toBeNull();
    expect(screen.queryAllByTestId("coach-block")).toHaveLength(0);
    expect(document.querySelector(".coach-riddle")?.textContent).toMatch(
      /^".+" é [A-Z]+$/,
    );
    expect(screen.getByRole("button", { name: "Ocultar" })).toBeInTheDocument();
    // A charada é a da pista aberta, e a letra pedida está no banco.
    const answer = document
      .querySelector(".coach-riddle strong")!
      .textContent!.trim();
    const next = document
      .querySelector(".coach-progress strong")!
      .textContent!.trim();
    expect(answer).toContain(next);
    expect(
      session().rack.some((id) => session().tiles[id].letter === next),
    ).toBe(true);
  });

  it("montar e confirmar a palavra do guia livre conta guide_word_done e o guia volta na vez seguinte", () => {
    toThirdMove();
    const before = session().scores.p;
    playGuided();
    expect(session().scores.p).toBeGreaterThan(before);
    expect(tracked.filter((t) => t.name === "guide_word_done")).toHaveLength(1);
    // Vez do rival: nada na tela.
    expect(coach()).toBeNull();
    backToPlayer();
    // Na vez seguinte ele espera de novo o jogador ficar parado.
    expect(coach()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(FREE_GUIDE_IDLE_MS);
    });
    expect(coach()?.getAttribute("data-free")).toBe("true");
  });

  it("quem já põe letras não vê o guia livre; parado, ele aparece", () => {
    toThirdMove(false);
    act(() => {
      vi.advanceTimersByTime(FREE_GUIDE_IDLE_MS - 1_000);
    });
    fireEvent.click(
      screen.queryAllByRole("button", { name: /^Inserir letra/ })[0],
    );
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(coach()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(FREE_GUIDE_IDLE_MS);
    });
    expect(coach()?.getAttribute("data-free")).toBe("true");
  });

  it("com o Assistente de jogo desligado não há guia livre", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    open();
    playGuided();
    backToPlayer();
    const ok = screen.queryByRole("button", { name: "Entendi" });
    if (ok) fireEvent.click(ok);
    fireEvent.click(screen.getByRole("switch", { name: /Assistente de jogo/ }));
    // Antes de desligar, o aviso explica o assistente; "Manter ligado" não muda nada.
    fireEvent.click(screen.getByRole("button", { name: "Manter ligado" }));
    expect(player().assistAuto).not.toBe(false);
    fireEvent.click(screen.getByRole("switch", { name: /Assistente de jogo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Desligar" }));
    expect(player().assistAuto).toBe(false);
    act(() => {
      vi.advanceTimersByTime(FREE_GUIDE_IDLE_MS * 2);
    });
    expect(coach()).toBeNull();
  });

  it("letra errada não é barrada: o guia livre só mostra, a jogada é do jogador", () => {
    toThirdMove();
    const next = document
      .querySelector(".coach-progress strong")!
      .textContent!.trim();
    const wrong = screen
      .getAllByRole("button", { name: /^Inserir letra/ })
      .find((b) => b.textContent?.trim() !== next);
    if (!wrong) return; // banco só com a letra certa: nada a testar nesta grade
    const placed = Object.keys(session().letters).length;
    fireEvent.click(wrong);
    expect(Object.keys(session().letters).length).toBe(placed + 1);
  });

  it("Ocultar some com o guia de vez e conta guide_hidden", () => {
    toThirdMove();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar" }));
    expect(coach()).toBeNull();
    expect(player().tipsSeen).toContain("guia");
    expect(tracked.some((t) => t.name === "guide_hidden")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Passar/ }));
    backToPlayer();
    expect(coach()).toBeNull();
  });

  it("quem pula a palavra guiada do tutorial não recebe o guia livre", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    open();
    act(() => {
      vi.advanceTimersByTime(SKIP_DELAY_MS);
    });
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    expect(player().tipsSeen).toEqual(
      expect.arrayContaining(["palavra", "guia"]),
    );
  });

  it("com o guia livre na tela o balão do curinga espera", () => {
    toThirdMove();
    patchSession((s) => ({
      ...s,
      supply: s.supply.filter((id) => id !== "joker"),
      rack: [...s.rack, "joker"],
    }));
    expect(coach()?.getAttribute("data-free")).toBe("true");
    expect(jokerTour()?.run).toBe(false);
    expect(player().jokerTourDone).toBe(false);
  });

  it("fora do primeiro duelo (quem já fez o tutorial abre a fase 1 normal) não há guia", () => {
    open({ tutorialDone: true, tipsSeen: ["palavra", "pista"] });
    expect(coach()).toBeNull();
  });

  it("contra rival que não é o fácil o tutorial guia as duas palavras e para aí", () => {
    open({}, "/play/vila-1?vs=medio");
    playGuided();
    backToPlayer();
    playGuided();
    backToPlayer();
    expect(player().tutorialDone).toBe(true);
    expect(coach()).toBeNull();
  });

  it("eventos da Playgama: palavra do guia livre e guia ocultado", () => {
    expect(playgamaEvents("guide_word_done", { word_length: 5 })).toEqual([
      ["tutorial_step", { step_id: "free_word", step_index: 3 }],
    ]);
    expect(playgamaEvents("guide_hidden", { letters_placed: 1 })).toEqual([
      ["tutorial_skipped", { step_id: "free_guide", letters_placed: 1 }],
    ]);
  });
});

describe("sugestão da ajuda refeita a cada vez do jogador", () => {
  const puzzle = levels[0];
  const base = new PuzzleEngine(puzzle).start("k", "facil");
  const ids = [...base.rack, ...base.supply].filter(
    (id) => !base.tiles[id].joker,
  );
  /** Banco de uma peça só (como logo depois de confirmar) e, depois, o banco reposto. */
  const cases = ids.flatMap((id) => {
    const lone = { ...base, rack: [id] };
    const first = moveSuggestion(puzzle, lone);
    if (!first) return [];
    for (const others of [
      ids.slice(0, 5),
      ids.slice(5, 10),
      ids.slice(10, 15),
    ]) {
      const full = { ...base, rack: [id, ...others.filter((o) => o !== id)] };
      const best = moveSuggestion(puzzle, full);
      if (best && best.wordId !== first.wordId)
        return [{ lone, full, first, best }];
    }
    return [];
  });

  it("a sugestão da vez anterior não é reaproveitada quando a vez volta", () => {
    expect(cases.length).toBeGreaterThan(0);
    const { lone, full, first, best } = cases[0];
    const { result, rerender } = renderHook(
      (p: { session: Session; turnKey: string }) =>
        useAssistSuggestion({
          enabled: true,
          puzzle,
          session: p.session,
          sessionKey: "k",
          turnKey: p.turnKey,
        }),
      { initialProps: { session: lone, turnKey: "ai:1" } },
    );
    expect(result.current.suggestion?.wordId).toBe(first.wordId);
    // Mesma vez: a sugestão fica enquanto vale (a peça segue no banco e a casa vazia).
    rerender({ session: full, turnKey: "ai:1" });
    expect(result.current.suggestion?.wordId).toBe(first.wordId);
    // Vez nova: é refeita com o banco de agora.
    rerender({ session: full, turnKey: "p:2" });
    expect(result.current.suggestion?.wordId).toBe(best.wordId);
    expect(result.current.suggestion?.cell).toBe(best.cell);
  });
});
