import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  boardPuzzles,
  DEFAULT_BOARD,
  startOnline,
  type OnlineRoom,
} from "../game/online";
import { memoryBackend, setOnlineBackend } from "../services/online";
import { MatchesWatcher, useMatches } from "../features/myMatches";
import { DuelCard } from "../features/DuelCard";
import { OnlineLobby } from "../features/OnlinePage";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

// Desafios enviados: aparecem no card do duelo (faixa + bottom sheet) e em "Minhas partidas",
// com o nome de quem foi desafiado e "Cancelar" (com confirmação; a aposta volta inteira).
const puzzle = boardPuzzles(DEFAULT_BOARD)[0];
const HOUR = 3_600_000;
let mem: ReturnType<typeof memoryBackend>;
const room = (over: Partial<OnlineRoom> = {}): OnlineRoom => ({
  code: "DES234",
  puzzleId: puzzle.id,
  host: { uid: "eu", name: "Gil", avatar: "jogador" },
  status: "waiting",
  rev: 0,
  state: startOnline(puzzle.id, "semente"),
  invite: { uid: "deilton", name: "Deilton" },
  createdAt: Date.now() - 2 * HOUR,
  updatedAt: Date.now() - 2 * HOUR,
  ...over,
});
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const listed = (codes: string[], extra: object = {}) =>
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      coins: 100,
      onlineMatches: codes,
      ...extra,
    },
    ready: true,
  });

beforeEach(() => {
  mem = memoryBackend();
  useMatches.setState({ rooms: {}, uid: undefined });
  setOnlineBackend(mem.as("eu"));
});
afterEach(() => {
  cleanup();
  setOnlineBackend(undefined);
});

const home = () =>
  render(
    <MemoryRouter>
      <MatchesWatcher />
      <DuelCard />
    </MemoryRouter>,
  );

describe("Desafios enviados no card do duelo", () => {
  it("sem desafio esperando, não há faixa", async () => {
    listed([]);
    home();
    await settle();
    expect(screen.queryByRole("button", { name: /desafio/i })).toBeNull();
  });
  it("faixa abre o bottom sheet; cancelar pergunta, apaga a sala e devolve a aposta", async () => {
    mem.rooms.set("DES234", room({ rules: { bet: 30, turnSeconds: 0 } }));
    mem.rooms.set(
      "OUT234",
      room({ code: "OUT234", invite: { uid: "fer", name: "Fernanda" } }),
    );
    // A aposta de 30 já saiu do saldo quando o desafio foi criado.
    listed(["DES234", "OUT234"], { wagers: { DES234: 30 } });
    home();
    await settle();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver os 2 desafios enviados, aguardando resposta",
      }),
    );
    const sheet = screen.getByRole("dialog", { name: "Desafios enviados" });
    expect(sheet).toHaveTextContent("Deilton");
    expect(sheet).toHaveTextContent("Fernanda");
    expect(sheet).toHaveTextContent("Aguardando resposta");
    expect(sheet).toHaveTextContent("há 2 h");
    // O desafio vale 48 h: os dois foram criados há 2 h, faltam 46 h.
    expect(
      within(sheet).getAllByLabelText("O desafio expira em 46 h"),
    ).toHaveLength(2);

    fireEvent.click(
      within(sheet).getByRole("button", {
        name: "Cancelar o desafio para Deilton",
      }),
    );
    const ask = screen.getByRole("alertdialog", {
      name: "Cancelar desafio para Deilton?",
    });
    // "Manter" fecha a pergunta sem mexer na sala.
    fireEvent.click(within(ask).getByRole("button", { name: "Manter" }));
    expect(mem.rooms.has("DES234")).toBe(true);

    fireEvent.click(
      within(sheet).getByRole("button", {
        name: "Cancelar o desafio para Deilton",
      }),
    );
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Cancelar desafio",
        }),
      );
    });
    await settle();
    expect(mem.rooms.has("DES234")).toBe(false);
    expect(usePlayer.getState().player.coins).toBe(130);
    expect(usePlayer.getState().player.onlineMatches).toEqual(["OUT234"]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Desafio para Deilton cancelado.",
    );
    expect(
      screen.queryByRole("button", { name: "Cancelar o desafio para Deilton" }),
    ).toBeNull();
  });
  it("se o outro aceitou no mesmo instante, a partida fica e o aviso diz isso", async () => {
    mem.rooms.set("DES234", room());
    listed(["DES234"]);
    home();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /desafio enviado/ }));
    // Deilton entra bem agora.
    mem.rooms.set("DES234", {
      ...room(),
      guest: { uid: "deilton", name: "Deilton", avatar: "jogador" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Cancelar o desafio para Deilton" }),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancelar desafio" }));
    });
    expect(mem.rooms.has("DES234")).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Deilton acabou de aceitar! A partida começou.",
    );
  });
});

describe("Desafios enviados fora da página do duelo online", () => {
  it("em Minhas partidas não aparecem: ficam só na tela inicial", async () => {
    mem.rooms.set("DES234", room());
    listed(["DES234"]);
    render(
      <MemoryRouter>
        <MatchesWatcher />
        <OnlineLobby />
      </MemoryRouter>,
    );
    await settle();
    expect(
      screen.queryByRole("region", { name: "Minhas partidas" }),
    ).toBeNull();
    expect(screen.queryByText("Deilton")).toBeNull();
  });
});
