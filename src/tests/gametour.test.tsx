import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PuzzlePage } from "../features/PuzzlePage";
import { SKIP_DELAY_MS } from "../features/puzzle/TutorialCoach";
import { initialPlayer, repository } from "../services/repository";
import { usePlayer } from "../stores/player";
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
type JoyProps = {
  run: boolean;
  steps: { target: string; title?: string; content?: unknown }[];
  locale: Record<string, string>;
  options: { buttons: string[]; skipBeacon: boolean };
  onEvent: (e: { status: string }) => void;
};
const calls = () =>
  ((globalThis as { __joyride?: JoyProps[] }).__joyride ?? []) as JoyProps[];
/** Últimas props do tour de apresentação ou do tour do curinga. */
const last = (first: string) =>
  [...calls()].reverse().find((p) => p.steps[0].target === first)!;
const tipAt = (target: string) => last(target);
/** Alguma dica (qualquer uma) está rodando agora? */
const anyRunning = () => {
  const latest = new Map<string, JoyProps>();
  for (const c of calls()) latest.set(c.steps[0].target, c);
  return [...latest.values()].some((c) => c.run);
};
const jokerTour = () => last(".letter-bank button.joker");
/** A dica que está montada agora (ao terminar uma, o componente reinicia sem dica e com run=false). */
const currentTip = () =>
  calls()
    .filter((c) => c.steps[0].target !== ".letter-bank button.joker")
    .at(-1)!;
beforeEach(() => {
  (globalThis as { __joyride?: JoyProps[] }).__joyride = [];
});
afterEach(() => cleanup());

function open(
  patch: Partial<typeof initialPlayer> = {},
  path = "/play/vila-1?vs=medio",
) {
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

describe("Dicas curtas da fase 1 (react-joyride)", () => {
  const seen = () => usePlayer.getState().player.tipsSeen;
  /** Primeira jogada guiada: toca as letras do banco (todas da palavra) e confirma. */
  const playGuided = () => {
    for (let i = 0; i < 6; i++) {
      if (
        document.querySelector(".coach")?.getAttribute("data-step") ===
        "confirm"
      )
        break;
      // A letra que o guia pede (o banco pode ter outras além das da palavra).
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
  /** O rival terminou a jogada: a vez volta ao jogador (a dica do duelo espera por isso). */
  const backToPlayer = (rounds = 1) =>
    act(() =>
      usePlayer.setState((st) => {
        const key = Object.keys(st.player.sessions)[0];
        const sess = st.player.sessions[key];
        return {
          player: {
            ...st.player,
            sessions: {
              ...st.player.sessions,
              [key]: {
                ...sess,
                versus: {
                  ...sess.versus,
                  turn: "p",
                  rngCount: Math.max(rounds, sess.versus.rngCount),
                },
              },
            },
          },
        };
      }),
    );
  /** Primeira jogada guiada e a vez de volta: momento da dica "Um de cada vez". */
  const playGuidedAndReturn = () => {
    playGuided();
    // Na vez do rival nenhuma dica aparece: o jogador vê a jogada primeiro.
    expect(anyRunning()).toBe(false);
    backToPlayer();
  };
  it("na jogada guiada nenhuma dica abre: o guia já explica (a dica do início saiu da fase 1)", () => {
    open();
    expect(document.querySelector(".coach")).not.toBeNull();
    expect(anyRunning()).toBe(false);
    fireEvent.click(
      screen.getAllByRole("button", { name: /^Inserir letra/ })[0],
    );
    expect(anyRunning()).toBe(false);
  });
  /** Troca o banco da partida (vazio: nenhuma pista fecha, então não há segunda palavra guiada). */
  let savedRack: string[] = [];
  const setRack = (rack?: string[]) =>
    act(() =>
      usePlayer.setState((st) => {
        const key = Object.keys(st.player.sessions)[0];
        const sess = st.player.sessions[key];
        if (!rack) savedRack = sess.rack;
        return {
          player: {
            ...st.player,
            sessions: {
              ...st.player.sessions,
              [key]: { ...sess, rack: rack ?? [] },
            },
          },
        };
      }),
    );
  const emptyRack = () => setRack();
  /** Primeira palavra, rival jogou, banco vazio: sobra o balão da charada (reserva). */
  const toRiddleTip = () => {
    playGuided();
    emptyRack();
    backToPlayer();
  };
  it("depois da primeira palavra nenhum balão abre: a segunda é guiada, com a charada resolvida", () => {
    open();
    playGuidedAndReturn();
    // Sem "Por turnos" nem "Descubra a charada" travando a tela.
    expect(anyRunning()).toBe(false);
    const coach = document.querySelector(".coach");
    expect(coach?.getAttribute("data-step")).toBe("word");
    expect(document.querySelector(".coach-riddle")?.textContent).toMatch(
      /^".+" é [A-Z]+$/,
    );
    expect(screen.getByText(/0 de \d letras/)).toBeInTheDocument();
    expect(seen()).not.toContain("duelo");
    // Montada e confirmada a segunda, o tutorial termina ali.
    playGuided();
    expect(seen()).toContain("pista");
    expect(usePlayer.getState().player.tutorialDone).toBe(true);
    expect(anyRunning()).toBe(false);
  });
  it("Pular na segunda palavra guiada a marca como vista, sem abrir balão", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    open();
    playGuidedAndReturn();
    act(() => {
      vi.advanceTimersByTime(SKIP_DELAY_MS);
    });
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    expect(seen()).toContain("pista");
    expect(document.querySelector(".coach")).toBeNull();
    expect(anyRunning()).toBe(false);
  });
  it("sem pista que o banco feche, vale o balão da charada, que já explica as letras úteis", () => {
    open();
    toRiddleTip();
    expect(document.querySelector(".coach")).toBeNull();
    const pista = tipAt(".selected-word");
    expect(pista.run).toBe(true);
    expect(pista.steps).toHaveLength(1);
    expect(pista.locale).toMatchObject({ last: "Entendi", skip: "Dispensar" });
    expect(pista.options.skipBeacon).toBe(true);
    expect(pista.steps[0].title).toBe("Descubra a charada");
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    expect(seen()).toContain("pista");
    expect(currentTip().run).toBe(false);
  });
  it("Trocar e Dica só aparecem na vez seguinte, depois da dica da charada", () => {
    open();
    toRiddleTip();
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    expect(currentTip().run).toBe(false);
    backToPlayer(4);
    expect(tipAt(".puzzle-tools").run).toBe(true);
  });
  it("‘Entendi’ marca só essa dica como vista; passos intermediários não a encerram", () => {
    open();
    toRiddleTip();
    act(() => tipAt(".selected-word").onEvent({ status: "running" }));
    expect(seen()).not.toContain("pista");
    expect(tipAt(".selected-word").run).toBe(true);
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    expect(seen()).toContain("pista");
    expect(usePlayer.getState().player.tourDone).toBe(false);
  });
  it("a faixa de passos some enquanto a dica da charada está aberta", () => {
    open();
    toRiddleTip();
    expect(tipAt(".selected-word").run).toBe(true);
    expect(document.querySelector(".tutorial-tip")?.className).toMatch(/quiet/);
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    expect(document.querySelector(".tutorial-tip")?.className).not.toMatch(
      /quiet/,
    );
  });
  it("com a troca de letras aberta nenhuma dica cobre a janela; abrir a troca vale como vista", () => {
    open();
    toRiddleTip();
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    setRack(savedRack);
    backToPlayer(4);
    expect(tipAt(".puzzle-tools").run).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Trocar/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(currentTip().run).toBe(false);
    expect(seen()).toContain("trocar");
  });
  it("‘Dispensar’ desliga todas as dicas", () => {
    open();
    toRiddleTip();
    act(() => tipAt(".selected-word").onEvent({ status: "skipped" }));
    expect(usePlayer.getState().player.tourDone).toBe(true);
    expect(currentTip().run).toBe(false);
  });
  it("não roda para quem já fez o tutorial, nem fora da fase 1", () => {
    open({ tutorialDone: true });
    expect(anyRunning()).toBe(false);
    cleanup();
    (globalThis as { __joyride?: JoyProps[] }).__joyride = [];
    open({}, "/play/vila-2?vs=medio");
    expect(anyRunning()).toBe(false);
  });
  it("dispensar o tutorial no ‘Pular’ também encerra as dicas", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    open();
    // O Pular do guia aparece depois de alguns segundos.
    act(() => {
      vi.advanceTimersByTime(SKIP_DELAY_MS);
    });
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    expect(anyRunning()).toBe(false);
  });
  it("jogador novo vê as dicas; quem já tinha progresso salvo não", async () => {
    const {
      tourDone: _t,
      tutorialDone: _d,
      tipsSeen: _s,
      ...old
    } = structuredClone(initialPlayer);
    void _t;
    void _d;
    void _s;
    vi.mocked(repository.load).mockResolvedValueOnce(
      old as typeof initialPlayer,
    );
    await usePlayer.getState().hydrate();
    expect(usePlayer.getState().player.tourDone).toBe(true);
    expect(usePlayer.getState().player.tipsSeen).toEqual([]);
    vi.mocked(repository.load).mockResolvedValueOnce(undefined);
    await usePlayer.getState().hydrate();
    expect(usePlayer.getState().player.tourDone).toBe(false);
  });
});

describe("Tour do curinga", () => {
  const key = "vs:vila-1:medio";
  const withJoker = () => {
    fireEvent.click(
      screen.getAllByRole("button", { name: /^Inserir letra/ })[0],
    );
    act(() =>
      usePlayer.setState((st) => {
        const s = st.player.sessions[key];
        return {
          player: {
            ...st.player,
            sessions: {
              ...st.player.sessions,
              [key]: {
                ...s,
                supply: s.supply.filter((id) => id !== "joker"),
                rack: [...s.rack, "joker"],
              },
            },
          },
        };
      }),
    );
  };
  it("não roda sem curinga; roda uma vez quando ele chega e depois fica quieto", () => {
    open({ tutorialDone: true });
    expect(jokerTour().run).toBe(false);
    withJoker();
    expect(jokerTour().run).toBe(true);
    expect(jokerTour().steps[0].title).toMatch(/curinga/i);
    act(() => jokerTour().onEvent({ status: "finished" }));
    expect(usePlayer.getState().player.jokerTourDone).toBe(true);
    expect(jokerTour().run).toBe(false);
  });
  it("deitado o balão abre ao lado do banco (acima e abaixo o botão saía do quadro)", () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes("landscape"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    })) as unknown as typeof window.matchMedia;
    try {
      open({ tutorialDone: true });
      expect((jokerTour().steps[0] as { placement?: string }).placement).toBe(
        "left",
      );
    } finally {
      window.matchMedia = original;
    }
  });
  it("quem já viu a apresentação não a vê de novo", () => {
    open({ tutorialDone: true, jokerTourDone: true });
    withJoker();
    expect(jokerTour().run).toBe(false);
  });
});
