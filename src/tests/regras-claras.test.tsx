import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PuzzlePage } from "../features/PuzzlePage";
import { Profile } from "../features/pages";
import { levels } from "../data/catalog";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const KEY = "vs:vila-1:medio";
function open(patch: Partial<Player> = {}, url = "/play/vila-1?vs=medio") {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), ...patch },
    ready: true,
  });
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/play/:id" element={<PuzzlePage />} />
        <Route path="/profile" element={<Profile />} />
      </Routes>
    </MemoryRouter>,
  );
}
const session = () => usePlayer.getState().player.sessions[KEY];
const cellEl = (k: string) =>
  document.querySelector<HTMLElement>(`[data-cell="${k}"]`)!;
const clue = () => document.querySelector(".selected-word h2")!.textContent;
const cursor = () =>
  document.querySelector<HTMLElement>(".cell.cursor")?.dataset.cell;
const wordsOf = (k: string) => cellEl(k).dataset.words!.split(" ");
const clueOf = (id: string) =>
  levels[0].words.find((w) => w.id === id)!.clue as string;
const pickClue = (id: string) =>
  fireEvent.click(
    [...document.querySelectorAll<HTMLElement>(".clue-half")].find((b) =>
      b.getAttribute("aria-label")!.includes(clueOf(id)),
    )!,
  );
/** Casa vazia de duas palavras que não é a primeira da palavra `id`. */
function crossing() {
  for (const el of document.querySelectorAll<HTMLElement>(".cell.letter")) {
    const k = el.dataset.cell!;
    const words = wordsOf(k);
    if (words.length < 2 || session()?.letters[k]) continue;
    for (const id of words) {
      pickClue(id);
      if (cursor() !== k) return { k, id, other: words.find((w) => w !== id)! };
    }
  }
  throw new Error("sem cruzamento");
}
/** Põe uma letra errada: a primeira do banco que não serve na casa marcada. */
function placeWrong() {
  const solution = solutionOf();
  for (const id of levels[0].words.map((w) => w.id)) {
    pickClue(id);
    const want = solution[cursor()!];
    const tile = [
      ...document.querySelectorAll<HTMLElement>(".letter-bank button"),
    ].find((b) => /^[A-Z]$/.test(b.textContent!) && b.textContent !== want);
    if (!tile) continue;
    fireEvent.click(tile);
    return;
  }
}
function solutionOf() {
  const out: Record<string, string> = {};
  for (const w of levels[0].words)
    [...w.answer].forEach((l, i) => {
      const down = w.direction === "vertical";
      out[`${w.startRow + (down ? i : 0)},${w.startCol + (down ? 0 : i)}`] = l;
    });
  return out;
}
const confirm = () =>
  fireEvent.click(
    screen.getByRole("button", { name: /^(Confirmar \d+ letras?)$/ }),
  );
const visible = () =>
  document.querySelector(".message-slot p:not(.message-hidden)")!;

describe("Casa de cruzamento", () => {
  it("o primeiro toque mantém a pista e marca a casa; o segundo troca de pista", () => {
    open({ tutorialDone: true });
    const { k, id, other } = crossing();
    fireEvent.click(cellEl(k));
    expect(clue()).toBe(clueOf(id));
    expect(cursor()).toBe(k);
    fireEvent.click(cellEl(k));
    expect(clue()).toBe(clueOf(other));
    expect(cursor()).toBe(k);
    fireEvent.click(cellEl(k));
    expect(clue()).toBe(clueOf(id));
  });

  it("tocar na casa já marcada pelo jogo não troca a pista", () => {
    open({ tutorialDone: true });
    const w = levels[0].words.find((x) => {
      pickClue(x.id);
      return wordsOf(cursor()!).length > 1;
    })!;
    fireEvent.click(cellEl(cursor()!));
    expect(clue()).toBe(clueOf(w.id));
  });

  it("depois do toque, a letra entra na casa e a próxima segue na mesma palavra", () => {
    open({ tutorialDone: true });
    const { k, id } = crossing();
    fireEvent.click(cellEl(k));
    fireEvent.click(
      document.querySelector<HTMLElement>(".letter-bank button")!,
    );
    expect(session().letters[k]).toBeTruthy();
    expect(clue()).toBe(clueOf(id));
    expect(wordsOf(cursor()!)).toContain(id);
  });
});

describe("Erro do jogador e jogada do rival", () => {
  const play = (patch: Partial<Player>) => {
    vi.useFakeTimers();
    open({ tutorialDone: true, ...patch });
    // Com pontos no placar, o erro desconta (o placar não passa de 0).
    act(() => {
      placeWrong();
    });
    act(() => {
      usePlayer.getState().update((p) => ({
        ...p,
        sessions: {
          ...p.sessions,
          [KEY]: { ...p.sessions[KEY], scores: { p: 5, ai: 0 } },
        },
      }));
    });
    confirm();
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(session().versus.turn).toBe("p");
  };

  it("primeiro erro: a regra fica na tela depois da jogada do rival, uma vez só", () => {
    play({});
    expect(document.querySelector(".msg-who")).toHaveTextContent("Você");
    expect(document.querySelector(".msg-chip.bad")).toHaveTextContent(
      "1 letra errada · −1",
    );
    expect(document.querySelector(".msg-note")).toHaveTextContent(
      "Cada letra errada tira 1 ponto",
    );
    // A jogada do rival continua na pílula e na frase do leitor de tela.
    expect(document.querySelector(".last-move")).not.toBeNull();
    expect(visible().querySelector(".sr-only")).toHaveTextContent(/Sabi/);
    expect(usePlayer.getState().player.tipsSeen).toContain("erro");
  });

  it("nos erros seguintes a linha de baixo conta o que o rival fez", () => {
    play({ tipsSeen: ["erro"] });
    expect(document.querySelector(".msg-chip.bad")).toHaveTextContent(
      "1 letra errada · −1",
    );
    expect(document.querySelector(".msg-note")).toHaveTextContent(/^Sabi /);
    // Depois de um tempo o painel volta ao progresso da palavra.
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(screen.getByTestId("word-progress")).toBeInTheDocument();
  });

  it("sem erro, só o aviso do rival (não repete a jogada anterior)", () => {
    vi.useFakeTimers();
    open({ tutorialDone: true });
    fireEvent.click(screen.getByRole("button", { name: "Passar a vez" }));
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(document.querySelector(".msg-who")).toBeNull();
    expect(visible()).toHaveTextContent(/^Sabi /);
  });
});

describe("Primeiro duelo", () => {
  it("dá as boas-vindas no balão do primeiro gesto e some na primeira letra", () => {
    open({}, "/play/vila-1");
    expect(document.querySelector(".coach-welcome")).toHaveTextContent(
      "Este é seu primeiro duelo contra o Bolota. Vamos jogar a primeira rodada juntos!",
    );
    // O lugar do Pular fica guardado antes de ele aparecer: o balão não muda de tamanho.
    expect(document.querySelector(".coach-skip")).toBeNull();
    expect(document.querySelector(".coach-bubble")).not.toHaveClass("no-skip");
    const next = document.querySelector(".coach-progress strong")!.textContent!;
    act(() => {
      fireEvent.keyDown(window, { key: next });
    });
    expect(document.querySelector(".coach-progress")).not.toBeNull();
    expect(document.querySelector(".coach-welcome")).toBeNull();
  });

  it("quem já terminou um duelo e revê o tutorial não lê 'seu primeiro duelo'", () => {
    open({ milestones: ["first_duel_end"] }, "/play/vila-1");
    expect(document.querySelector(".coach")).not.toBeNull();
    expect(document.querySelector(".coach-welcome")).toBeNull();
  });
});

it("Ajustes abre o Como jogar com as regras de pontos em páginas, e o Entendi fecha", async () => {
  open({}, "/profile?aba=ajustes");
  fireEvent.click(screen.getByRole("button", { name: "Como jogar" }));
  const sheet = screen.getByRole("dialog", { name: "Como jogar" });
  expect(sheet).toHaveTextContent("Letra certa+1");
  expect(sheet).toHaveTextContent("Letra errada−1");
  expect(sheet).toHaveTextContent("Casa bônus +2 ou +3");
  expect(sheet).toHaveTextContent("Fechou a palavra: +1 por letra");
  expect(sheet).toHaveTextContent("Mais pontos no fim vence!");
  // Uma página por vez: Próximo até a última, onde o botão vira Entendi; dá para voltar.
  const tap = (name: string) =>
    fireEvent.click(within(sheet).getByRole("button", { name }));
  expect(sheet).toHaveTextContent("Página 1 de 4");
  expect(within(sheet).queryByRole("button", { name: "Voltar" })).toBeNull();
  tap("Próximo");
  tap("Próximo");
  tap("Voltar");
  expect(sheet).toHaveTextContent("Página 2 de 4");
  tap("Próximo");
  tap("Próximo");
  expect(sheet).toHaveTextContent("Página 4 de 4");
  tap("Entendi");
  await waitFor(() => expect(sheet).not.toBeInTheDocument());
});
