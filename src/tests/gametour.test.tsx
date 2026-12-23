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
      const tiles = screen.queryAllByRole("button", { name: /^Inserir letra/ });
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
  it("a dica do duelo surge na primeira vez do rival, com um só passo em português; depois a da charada, que já explica as letras úteis", () => {
    open();
    playGuidedAndReturn();
    const tip = tipAt(".versus-score");
    expect(tip.run).toBe(true);
    expect(tip.steps).toHaveLength(1);
    expect(tip.locale).toMatchObject({ last: "Entendi", skip: "Dispensar" });
    expect(tip.options.skipBeacon).toBe(true);
    act(() => tipAt(".versus-score").onEvent({ status: "finished" }));
    expect(seen()).toContain("duelo");
    // Primeira vez livre: a pista é uma charada, com o exemplo da pista em jogo.
    const pista = tipAt(".selected-word");
    expect(pista.run).toBe(true);
    expect(pista.steps[0].title).toBe("Descubra a charada");
    expect(String(pista.steps[0].content)).toMatch(
      /^Cada pista é uma charada: ".+" é [A-Z]+\. Coloque só as letras do banco que encaixam/,
    );
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    expect(seen()).toContain("pista");
    // Sem um terceiro balão seguido: a das letras úteis entrou na da charada.
    expect(currentTip().run).toBe(false);
  });
  it("Trocar e Dica só aparecem na vez seguinte, depois da dica da charada", () => {
    open();
    playGuidedAndReturn();
    act(() => tipAt(".versus-score").onEvent({ status: "finished" }));
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    expect(seen()).toContain("pista");
    expect(currentTip().run).toBe(false);
    // O jogador confirmou e o rival jogou: a vez volta e entra Trocar e Dica.
    backToPlayer(4);
    expect(tipAt(".puzzle-tools").run).toBe(true);
  });
  it("‘Entendi’ marca só essa dica como vista; passos intermediários não a encerram", () => {
    open();
    playGuidedAndReturn();
    act(() => tipAt(".versus-score").onEvent({ status: "running" }));
    expect(seen()).not.toContain("duelo");
    expect(tipAt(".versus-score").run).toBe(true);
    act(() => tipAt(".versus-score").onEvent({ status: "finished" }));
    expect(seen()).toContain("duelo");
    expect(usePlayer.getState().player.tourDone).toBe(false);
    // Já é a vez do jogador: a próxima da fila (a charada) entra no lugar.
    expect(currentTip().steps[0].target).toBe(".selected-word");
  });
  it("a faixa de passos some enquanto a dica do duelo está aberta", () => {
    open();
    playGuidedAndReturn();
    expect(tipAt(".versus-score").run).toBe(true);
    expect(document.querySelector(".tutorial-tip")?.className).toMatch(/quiet/);
    act(() => tipAt(".versus-score").onEvent({ status: "finished" }));
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    expect(document.querySelector(".tutorial-tip")?.className).not.toMatch(
      /quiet/,
    );
  });
  it("com a troca de letras aberta nenhuma dica cobre a janela; abrir a troca vale como vista", () => {
    open();
    playGuidedAndReturn();
    act(() => tipAt(".versus-score").onEvent({ status: "finished" }));
    act(() => tipAt(".selected-word").onEvent({ status: "finished" }));
    backToPlayer(4);
    expect(tipAt(".puzzle-tools").run).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Trocar/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(currentTip().run).toBe(false);
    expect(seen()).toContain("trocar");
  });
  it("‘Dispensar’ desliga todas as dicas", () => {
    open();
    playGuidedAndReturn();
    act(() => tipAt(".versus-score").onEvent({ status: "skipped" }));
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
  it("quem já viu a apresentação não a vê de novo", () => {
    open({ tutorialDone: true, jokerTourDone: true });
    withJoker();
    expect(jokerTour().run).toBe(false);
  });
});
