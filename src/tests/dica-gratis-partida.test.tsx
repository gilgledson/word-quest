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
import {
  PuzzleEngine,
  positions,
  type Session,
} from "../game/crossword-engine";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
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
  vi.restoreAllMocks();
});

/**
 * Jogador novo no 1º duelo (fácil, curto) da fase 1, já depois da palavra guiada: o resto do duelo é
 * jogado sem o coach.
 */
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
const session = (): Session =>
  Object.values(player().sessions).find(Boolean) as Session;
const hintBtn = () => screen.getByRole("button", { name: "Dica" });
const events = (name: string) =>
  track.mock.calls.filter((c) => c[0] === name).map((c) => c[1]);
/** O app vai para segundo plano e volta: manda o `stuck_nudge_shown` guardado da sugestão atual. */
function flushNudges() {
  const hide = (hidden: boolean) => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  };
  hide(true);
  hide(false);
}

describe("dica grátis de boas-vindas na partida", () => {
  it("o 1º duelo é fácil e curto (onde a ajuda vale)", () => {
    open();
    fireEvent.click(hintBtn());
    expect(session().versus.level).toBe("facil");
    expect(session().versus.rounds).toBeGreaterThan(0);
  });

  it("com 0 moedas, a 1ª dica sai grátis e gasta 1 das 5", () => {
    open({ coins: 0 });
    expect(hintBtn()).toHaveTextContent("grátis");
    fireEvent.click(hintBtn());
    expect(session().hints).toBe(1);
    expect(player().coins).toBe(0);
    expect(player().starterHintsUsed).toBe(1);
    expect(events("hint_used")[0]).toMatchObject({
      price: 0,
      free_reason: "starter",
    });
    // A 2ª já é paga: sem moedas, não sai e não gasta mais nada.
    expect(hintBtn()).toHaveTextContent("40");
    fireEvent.click(hintBtn());
    expect(session().hints).toBe(1);
    expect(player().starterHintsUsed).toBe(1);
  });

  it("dois toques seguidos não gastam duas dicas de boas-vindas", () => {
    open({ coins: 100 });
    const btn = hintBtn();
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(player().starterHintsUsed).toBe(1);
    // O 2º toque é uma 2ª dica, cobrada pelo preço normal.
    expect(session().hints).toBe(2);
    expect(player().coins).toBe(60);
  });

  it("se a dica não for aplicada, nada é gasto", () => {
    vi.spyOn(PuzzleEngine.prototype, "hint").mockReturnValue(undefined);
    open({ coins: 0 });
    fireEvent.click(hintBtn());
    expect(player().starterHintsUsed).toBe(0);
    expect(events("hint_used")).toEqual([]);
  });

  it("sem saldo, a dica tem o preço normal", () => {
    open({ starterHintsUsed: 5 });
    expect(hintBtn()).toHaveTextContent("20");
    fireEvent.click(hintBtn());
    expect(player().coins).toBe(80);
    expect(events("hint_used")[0]).toMatchObject({ free_reason: "none" });
  });

  it("Plus: grátis sem gastar o saldo de boas-vindas", () => {
    open({
      premium: { plusUntil: Date.now() + 86_400_000 } as Player["premium"],
    });
    fireEvent.click(hintBtn());
    expect(player().starterHintsUsed).toBe(0);
    expect(events("hint_used")[0]).toMatchObject({ free_reason: "plus" });
  });
});

describe("assistência automática na partida", () => {
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const T = ASSIST_MS_FIRST;
  const animated = () =>
    document.querySelectorAll(
      ".letter-bank button.assist-tile, .letter-bank button.stuck-tile",
    );
  const letterOfCell = (key: string) =>
    level.words.flatMap((w) => positions(w)).find((c) => c.key === key)!.letter;

  it("fase 1: pista, uma peça, peça e casa, mão e Dica grátis — uma letra por vez, sem colocar nada", () => {
    vi.useFakeTimers();
    open();
    expect(document.querySelector(".assist-word")).toBeNull();
    advance(T[1]);
    expect(document.querySelector(".cell.assist-word")).not.toBeNull();
    expect(animated()).toHaveLength(0);
    advance(T[2] - T[1]);
    expect(animated()).toHaveLength(1);
    const tileId = (animated()[0] as HTMLElement).dataset.tile;
    expect(document.querySelector(".stuck-cell")).toBeNull();
    advance(T[3] - T[2]);
    expect(animated()).toHaveLength(1);
    const tile = document.querySelector(
      ".letter-bank button.stuck-tile",
    ) as HTMLElement;
    expect(tile.dataset.tile).toBe(tileId);
    const key = (document.querySelector(".cell.stuck-cell") as HTMLElement)
      .dataset.cell!;
    expect(tile.getAttribute("aria-label")).toBe(
      `Inserir letra ${letterOfCell(key)}`,
    );
    expect(document.querySelector(".stuck-drag-hand")).toBeNull();
    advance(T[4] - T[3]);
    expect(document.querySelector(".stuck-drag-hand")).not.toBeNull();
    expect(hintBtn()).not.toHaveClass("stuck-pulse");
    advance(T[5] - T[4]);
    expect(hintBtn()).toHaveClass("stuck-pulse");
    expect(
      screen.getByText("Travou? Sua primeira dica é grátis!"),
    ).toBeInTheDocument();
    expect(document.querySelector(".stuck-drag-hand")).toBeNull();
    // Nada colocado, nada gasto.
    expect(session()?.letters[key]).toBeUndefined();
    expect(player().coins).toBe(100);
    // Um evento só para a sugestão, com a maior etapa e quantas apareceram.
    flushNudges();
    const shown = events("stuck_nudge_shown");
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({
      step: "free_hint",
      steps: 5,
      tier: "1-5",
      reason: "idle",
      free_available: true,
      level_number: 1,
      mode: "campaign",
    });
    // Usou a Dica: os destaques somem.
    fireEvent.click(hintBtn());
    expect(document.querySelector(".assist-word")).toBeNull();
    expect(document.querySelector(".stuck-pulse")).toBeNull();
    expect(animated()).toHaveLength(0);
    expect(document.querySelector(".stuck-cell")).toBeNull();
  });

  it("tocar numa peça apaga a ajuda e recomeça a contagem", () => {
    vi.useFakeTimers();
    open();
    advance(T[4]);
    expect(document.querySelector(".stuck-drag-hand")).not.toBeNull();
    fireEvent.pointerDown(animated()[0]);
    expect(document.querySelector(".stuck-drag-hand")).toBeNull();
    expect(animated()).toHaveLength(0);
    advance(T[4]);
    expect(document.querySelector(".stuck-drag-hand")).not.toBeNull();
  });

  it("seguiu a sugestão: assist_followed uma vez, e a palavra não mostra outra letra", () => {
    vi.useFakeTimers();
    open();
    advance(T[3]);
    const cellEl = document.querySelector(".cell.stuck-cell") as HTMLElement;
    const key = cellEl.dataset.cell!;
    flushNudges();
    const first = events("stuck_nudge_shown")[0].suggestion_id;
    const tile = document.querySelector(".letter-bank button.stuck-tile")!;
    const [r, c] = key.split(",").map(Number);
    fireEvent.click(
      screen.getByRole("button", {
        name: `Linha ${r + 1}, coluna ${c + 1}: vazia`,
      }),
    );
    fireEvent.click(tile);
    const followed = events("assist_followed");
    expect(followed).toHaveLength(1);
    expect(followed[0]).toMatchObject({
      same_cell: true,
      step: "letter_cell",
      suggestion_id: first,
      tier: "1-5",
    });
    // Limite de revelação: a palavra que já mostrou uma letra não mostra a próxima.
    const word = level.words.find((w) =>
      positions(w).some((p) => p.key === key),
    )!;
    const wordCells = positions(word).map((p) => p.key);
    advance(T[3]);
    const next = document.querySelector(
      ".cell.stuck-cell",
    ) as HTMLElement | null;
    if (next) expect(wordCells).not.toContain(next.dataset.cell);
    expect(events("assist_followed")).toHaveLength(1);
  });

  it("sem dica grátis: a Dica paga não pulsa nem aparece a frase", () => {
    vi.useFakeTimers();
    open({ starterHintsUsed: 5 });
    advance(60_000);
    expect(hintBtn()).not.toHaveClass("stuck-pulse");
    expect(
      screen.queryByText("Travou? Sua primeira dica é grátis!"),
    ).toBeNull();
    expect(document.querySelector(".stuck-drag-hand")).not.toBeNull();
    expect(player().coins).toBe(100);
    flushNudges();
    expect(events("stuck_nudge_shown")).toMatchObject([
      { step: "hand", steps: 4 },
    ]);
  });

  it("com uma janela aberta (Trocar), o relógio para", () => {
    vi.useFakeTimers();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
    advance(30_000);
    flushNudges();
    expect(events("stuck_nudge_shown")).toEqual([]);
  });

  it("sugestões desligadas: nada aparece; animações de ajuda desligadas: sem a mão, destaques parados", () => {
    vi.useFakeTimers();
    open({ assistAuto: false });
    advance(60_000);
    expect(document.querySelector(".assist-word")).toBeNull();
    flushNudges();
    expect(events("stuck_nudge_shown")).toEqual([]);
    cleanup();
    track.mockClear();
    open({ assistMotion: false });
    advance(60_000);
    expect(document.querySelector(".puzzle-page.assist-still")).not.toBeNull();
    expect(document.querySelector(".stuck-cell")).not.toBeNull();
    expect(document.querySelector(".stuck-drag-hand")).toBeNull();
    // Sem a mão: pista, peça, peça e casa, e a Dica grátis (4 etapas, nunca a 4).
    flushNudges();
    expect(events("stuck_nudge_shown")).toMatchObject([
      { step: "free_hint", steps: 4 },
    ]);
  });

  /** Fase N da Aventura, com as anteriores vencidas (veterano, sem dicas de boas-vindas). */
  function openLevel(n: number) {
    const lv = levels[n - 1];
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        tutorialDone: true,
        tourDone: true,
        jokerTourDone: true,
        tipsSeen: ["palavra", "inicio", "duelo", "pista", "trocar", "video"],
        starterHintsUsed: 5,
        stars: Object.fromEntries(levels.slice(0, n - 1).map((l) => [l.id, 3])),
      },
      ready: true,
    });
    render(
      <MemoryRouter initialEntries={[`/play/${lv.id}`]}>
        <Routes>
          <Route path="/play/:id" element={<PuzzlePage />} />
        </Routes>
      </MemoryRouter>,
    );
  }
  const stepsShown = () => {
    flushNudges();
    return events("stuck_nudge_shown").map((e) => e.step);
  };

  it("a intensidade cai com a fase", () => {
    vi.useFakeTimers();
    let checked = 0;
    const cases: [number, string[], string][] = [
      [8, ["clue", "letters", "letter_cell"], "6-10"],
      [15, ["clue", "letters"], "11-20"],
      [30, ["clue"], "21-50"],
    ];
    for (const [n, steps, tier] of cases) {
      track.mockClear();
      openLevel(n);
      advance(60_000);
      if (!stepsShown().length) {
        // Fase em que o rival começa ou o banco não tem jogada: nada a conferir aqui.
        cleanup();
        continue;
      }
      expect(stepsShown()).toEqual([steps[steps.length - 1]]);
      expect(events("stuck_nudge_shown")[0]).toMatchObject({
        tier,
        steps: steps.length,
      });
      expect(document.querySelector(".stuck-drag-hand")).toBeNull();
      expect(animated().length).toBeLessThanOrEqual(1);
      if (n === 15) expect(document.querySelector(".stuck-cell")).toBeNull();
      checked++;
      cleanup();
    }
    expect(checked).toBeGreaterThanOrEqual(2);
  });
});

describe("medição da 1ª palavra livre", () => {
  /** Põe as letras certas da palavra escolhida (toca a casa, depois a peça) e confirma. */
  function solveSelected() {
    const clue = document.querySelector(".selected-word h2")!.textContent;
    const word = level.words.find((w) => w.clue === clue)!;
    for (const c of positions(word)) {
      if (session()?.letters[c.key]) continue;
      const [r, col] = c.key.split(",").map(Number);
      fireEvent.click(
        screen.getByRole("button", {
          name: `Linha ${r + 1}, coluna ${col + 1}: vazia`,
        }),
      );
      fireEvent.click(
        screen.getAllByRole("button", { name: `Inserir letra ${c.letter}` })[0],
      );
    }
    fireEvent.click(screen.getByRole("button", { name: /^Confirmar/ }));
    return word;
  }

  it("começa uma vez e só conta o acerto quando o motor aceita a palavra", () => {
    open();
    expect(events("first_free_word_started")).toHaveLength(1);
    const word = solveSelected();
    const done = events("first_free_word_completed");
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({
      completed_initial_word: true,
      completed_word_length: positions(word).length,
      word_switches: 0,
      wrong_attempts: 0,
      hint_used: false,
    });
    expect(player().milestones).toContain("first_free_word_completed");
  });

  it("letra errada confirmada não conta como acerto", () => {
    open();
    const [btn] = screen.getAllByRole("button", { name: /^Inserir letra/ });
    const clue = document.querySelector(".selected-word h2")!.textContent;
    const word = level.words.find((w) => w.clue === clue)!;
    const c = positions(word)[0];
    const letter = btn.getAttribute("aria-label")!.slice(-1);
    if (letter === c.letter) return; // banco sem letra errada nesta semente
    const [r, col] = c.key.split(",").map(Number);
    fireEvent.click(
      screen.getByRole("button", {
        name: `Linha ${r + 1}, coluna ${col + 1}: vazia`,
      }),
    );
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("button", { name: /^Confirmar/ }));
    expect(events("first_free_word_completed")).toEqual([]);
  });

  it("pôr letra em outra pista antes do 1º acerto conta em word_switches", () => {
    open();
    const first = document.querySelector(".selected-word h2")!.textContent;
    const initial = level.words.find((w) => w.clue === first)!;
    const initialCells = positions(initial).map((c) => c.key);
    const letters = screen
      .getAllByRole("button", { name: /^Inserir letra/ })
      .map((b) => b.getAttribute("aria-label")!.slice(-1));
    // Uma casa vazia de outra pista, fora da sugerida.
    const other = level.words.find(
      (w) =>
        w.id !== initial.id &&
        positions(w).some((c) => !initialCells.includes(c.key)),
    )!;
    const spot = positions(other).find((c) => !initialCells.includes(c.key))!;
    const [r, col] = spot.key.split(",").map(Number);
    fireEvent.click(
      screen.getByRole("button", {
        name: `Linha ${r + 1}, coluna ${col + 1}: vazia`,
      }),
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: `Inserir letra ${letters[0]}` })[0],
    );
    cleanup();
    expect(events("first_free_word_abandoned")[0]).toMatchObject({
      word_switches: 1,
    });
  });

  it("só tocar casas (horizontal/vertical) não conta como troca", () => {
    open();
    const first = document.querySelector(".selected-word h2")!.textContent;
    const initial = level.words.find((w) => w.clue === first)!;
    const [r, col] = positions(initial)[0].key.split(",").map(Number);
    const target = () =>
      screen.getAllByRole("button", {
        name: new RegExp(`^Linha ${r + 1}, coluna ${col + 1}:`),
      })[0];
    fireEvent.click(target());
    fireEvent.click(target());
    cleanup();
    expect(events("first_free_word_abandoned")[0]).toMatchObject({
      word_switches: 0,
    });
  });
});
