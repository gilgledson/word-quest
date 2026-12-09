import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PuzzlePage } from "../features/PuzzlePage";
import { levels } from "../data/catalog";
import { positions, type Session } from "../game/crossword-engine";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import { emptyMastery } from "../game/mastery";
import {
  MASTERY_DEV_KEY,
  masteryDiagnostics,
} from "../features/puzzle/useMasteryTracker";
import { ASSIST_MS_FIRST } from "../features/puzzle/assistanceConfig";

const track = vi.fn();
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return { ...mod, track: (...a: unknown[]) => track(...a) };
});
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});

const level = levels[0];
beforeEach(() => track.mockClear());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

function open(extra: Partial<Player> = {}) {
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
const player = () => usePlayer.getState().player;
const session = (): Session | undefined =>
  Object.values(player().sessions).find(Boolean) as Session | undefined;
const selectedWord = () => {
  const clue = document.querySelector(".selected-word h2")!.textContent;
  return level.words.find((w) => w.clue === clue)!;
};
const cellBtn = (key: string) => {
  const [r, c] = key.split(",").map(Number);
  return screen.getByRole("button", {
    name: `Linha ${r + 1}, coluna ${c + 1}: vazia`,
  });
};
/** Põe as letras certas da palavra escolhida e confirma. */
function solveSelected() {
  const word = selectedWord();
  for (const c of positions(word)) {
    if (session()?.letters[c.key]) continue;
    fireEvent.click(cellBtn(c.key));
    fireEvent.click(
      screen.getAllByRole("button", { name: `Inserir letra ${c.letter}` })[0],
    );
  }
  fireEvent.click(screen.getByRole("button", { name: /^Confirmar/ }));
  return word;
}
const samples = () => player().mastery?.samples ?? [];

describe("Índice de Domínio na partida (observe)", () => {
  it("palavra resolvida sozinho vira uma amostra concluída, com a evidência mecânica", () => {
    open();
    const word = solveSelected();
    const s = samples().find((x) => x.wordId === word.id)!;
    expect(s).toMatchObject({
      outcome: "completed",
      incorrectPlacements: 0,
      hintUsed: false,
      highestAssistanceShown: 0,
      assistEligible: true,
    });
    // Tocar nas casas troca a pista selecionada (cruzadas): mesmo assim, uma amostra só, com todas
    // as letras do jogador.
    expect(samples()).toHaveLength(1);
    expect(s.correctPlacements).toBe(positions(word).length);
    expect(player().mastery!.mechanics.confirmations).toBe(1);
    expect(player().mastery!.mechanics.placements).toBe(s.correctPlacements);
    expect(player().mastery!.mechanics.failures).toBe(0);
  });

  it("letra da Dica não conta como acerto do jogador", () => {
    open();
    const word = selectedWord();
    fireEvent.click(screen.getByRole("button", { name: "Dica" }));
    solveSelected();
    const s = samples().find((x) => x.wordId === word.id)!;
    expect(s.hintUsed).toBe(true);
    expect(s.hintFree).toBe(true);
    expect(s.correctPlacements).toBe(positions(word).length - 1);
  });

  it("confirmação com letra errada conta na precisão, não como falha de interação", () => {
    open();
    const word = selectedWord();
    const c = positions(word)[0];
    const wrong = screen
      .getAllByRole("button", { name: /^Inserir letra/ })
      .find((b) => b.getAttribute("aria-label")!.slice(-1) !== c.letter);
    if (!wrong) return; // banco sem letra errada nesta semente
    fireEvent.click(cellBtn(c.key));
    fireEvent.click(wrong);
    fireEvent.click(screen.getByRole("button", { name: /^Confirmar/ }));
    expect(player().mastery!.mechanics.failures).toBe(0);
    expect(player().mastery!.mechanics.confirmations).toBe(1);
  });

  it("a assistência da v3 aparece igual em observe e a etapa mostrada é registrada na palavra", () => {
    vi.useFakeTimers();
    open();
    act(() => void vi.advanceTimersByTime(ASSIST_MS_FIRST[3]));
    expect(document.querySelector(".stuck-cell")).not.toBeNull();
    vi.useRealTimers();
    const word = selectedWord();
    solveSelected();
    const s = samples().find((x) => x.wordId === word.id);
    expect(s?.highestAssistanceShown).toBeGreaterThanOrEqual(1);
    expect(masteryDiagnostics()).toMatchObject({
      control: "observe",
      applied: "v3",
    });
  });

  it("com as sugestões desligadas a coleta continua (sem elegibilidade)", () => {
    open({ assistAuto: false });
    const word = solveSelected();
    expect(samples().find((x) => x.wordId === word.id)).toMatchObject({
      outcome: "completed",
      assistEligible: false,
    });
  });
});

describe("Índice de Domínio na partida (active, só em desenvolvimento)", () => {
  const standby = () => ({
    ...emptyMastery(),
    recommended: "standby" as const,
    handRetired: true,
  });
  it("standby: nenhuma etapa aparece; 2 erros na palavra liberam só a pista", () => {
    localStorage.setItem(MASTERY_DEV_KEY, "active");
    vi.useFakeTimers();
    open({ mastery: standby(), starterHintsUsed: 5 });
    act(() => void vi.advanceTimersByTime(60_000));
    expect(document.querySelector(".assist-word")).toBeNull();
    expect(document.querySelector(".stuck-cell")).toBeNull();
    const word = selectedWord();
    const wrongs = screen
      .getAllByRole("button", { name: /^Inserir letra/ })
      .filter((b) =>
        positions(word).every(
          (c) => c.letter !== b.getAttribute("aria-label")!.slice(-1),
        ),
      );
    if (wrongs.length < 2) return;
    const cells = positions(word).slice(0, 2);
    fireEvent.click(cellBtn(cells[0].key));
    fireEvent.click(wrongs[0]);
    fireEvent.click(cellBtn(cells[1].key));
    fireEvent.click(
      screen
        .getAllByRole("button", { name: /^Inserir letra/ })
        .find((b) =>
          positions(word).every(
            (c) => c.letter !== b.getAttribute("aria-label")!.slice(-1),
          ),
        )!,
    );
    act(() => void vi.advanceTimersByTime(60_000));
    expect(document.querySelector(".stuck-cell")).toBeNull();
    expect(document.querySelector(".stuck-drag-hand")).toBeNull();
  });
});

describe("Índice de Domínio: jogadas do rival", () => {
  it("letras que o rival trava não contam como acerto do jogador", async () => {
    vi.useFakeTimers();
    open();
    solveSelected();
    // O rival joga e devolve a vez.
    await act(async () => void vi.advanceTimersByTime(20_000));
    const mine = new Set(
      samples().flatMap((s) => (s.outcome === "completed" ? [s.wordId] : [])),
    );
    const placements = player().mastery!.mechanics.placements;
    const credited = samples().reduce((n, s) => n + s.correctPlacements, 0);
    expect(credited).toBeLessThanOrEqual(placements);
    expect(mine.size).toBeGreaterThan(0);
  });
});

describe("Índice de Domínio: palavra deixada com dificuldade", () => {
  it("uma confirmação recusada e sair da partida: amostra de dificuldade", () => {
    open();
    const word = selectedWord();
    const c = positions(word)[0];
    const wrong = screen
      .getAllByRole("button", { name: /^Inserir letra/ })
      .find((b) => b.getAttribute("aria-label")!.slice(-1) !== c.letter);
    if (!wrong) return;
    fireEvent.click(cellBtn(c.key));
    fireEvent.click(wrong);
    fireEvent.click(screen.getByRole("button", { name: /^Confirmar/ }));
    cleanup(); // sai da partida
    // O erro vai para a palavra selecionada (tocar na casa pode ter escolhido a cruzada).
    expect(samples()).toHaveLength(1);
    const s = samples()[0];
    expect(
      level.words.find((w) => w.id === s.wordId)!.answer.length,
    ).toBeGreaterThan(0);
    expect(s).toMatchObject({
      outcome: "difficulty",
      invalidConfirmations: 1,
      correctPlacements: 0,
    });
  });
});
