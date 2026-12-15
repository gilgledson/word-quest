import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { weekOf } from "../../functions/league.js";
import {
  LeaguePage,
  LeagueHomeCard,
  refreshLeague,
  standings,
  useLeague,
} from "../features/League";
import { useSentRequests } from "../features/friendActions";
import { useInbox } from "../features/inbox";
import { setLeagueBackend, type LeagueEntry } from "../services/league";
import { setOnlineBackend, type OnlineBackend } from "../services/online";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

// Botões de desafiar e de pedir amizade no ranking e o card "Rivais da sua liga" (referência:
// docs/referencias/amizade-liga-home-chatgpt.png).
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
vi.mock("../services/push", () => ({ enableDuelPush: vi.fn() }));
const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});

const week = weekOf(Date.now());
const NAMES = ["Ana", "Lucas", "Bia", "Rafa", "Duda", "Leo", "Carol"];
/** Grupo: Ana 800, Lucas 700… Carol 200; o jogador ("me") com `xp`. */
const group = (xp: number): LeagueEntry[] => [
  ...NAMES.map((name, i) => ({
    uid: `u${i}`,
    name,
    avatar: "menina",
    xp: 800 - i * 100,
    at: i,
  })),
  { uid: "me", name: "Gil", avatar: "jogador", xp, at: 99 },
];
const player = (xp: number): Player =>
  ({
    ...structuredClone(initialPlayer),
    name: "Gil",
    tutorialDone: true,
    league: { week, xp, sent: xp, seat: { tier: "bronze", group: "1" } },
  }) as Player;

function setup(xp: number, online: Partial<OnlineBackend> = {}) {
  usePlayer.setState({ player: player(xp), ready: true });
  setLeagueBackend({
    uid: async () => "me",
    join: async () => ({ week, tier: "bronze", group: "1" }),
    send: async () => {},
    group: async () => group(xp),
    state: async () => ({ tier: "bronze" }),
  });
  const asked: string[] = [];
  setOnlineBackend({
    uid: async () => "me",
    askFriend: async (to: string) => {
      asked.push(to);
    },
    ...online,
  } as unknown as OnlineBackend);
  return asked;
}

afterEach(() => {
  cleanup();
  setLeagueBackend(undefined);
  setOnlineBackend(undefined);
  useLeague.setState({ status: "idle", entries: [], me: undefined });
  useInbox.setState({ challenges: [], requests: [], friends: [] });
  useSentRequests.setState({ sent: [] });
  localStorage.clear();
  tracked.length = 0;
});

describe("card da liga na tela inicial", () => {
  // Desde 14/12/2026 o card só mostra a posição e o prazo: os rivais (com Desafiar) ficam na
  // página da liga.
  it("mostra a liga sem a lista de rivais", async () => {
    setup(450);
    await refreshLeague();
    const { container } = render(
      <MemoryRouter>
        <LeagueHomeCard />
      </MemoryRouter>,
    );
    expect(container.querySelector(".league-card")).not.toBeNull();
    expect(container.querySelector(".league-rivals")).toBeNull();
    expect(screen.queryByText("Rivais da sua liga")).toBeNull();
    expect(
      screen.queryByRole("link", { name: /Desafiar .* para um duelo/ }),
    ).toBeNull();
  });
});

describe("botões no ranking da liga", () => {
  it("cada outro jogador tem Desafiar e Adicionar amigo; a linha do jogador não", async () => {
    setup(450);
    render(
      <MemoryRouter>
        <LeaguePage />
      </MemoryRouter>,
    );
    const mine = (await screen.findByText("Você")).closest("li")!;
    expect(within(mine).queryByRole("button")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Desafiar Duda para um duelo" }),
    ).toHaveAttribute("href", "/online/nova?desafio=u4&nome=Duda");
    expect(
      screen.getAllByRole("button", { name: /^Adicionar .* como amigo$/ }),
    ).toHaveLength(NAMES.length);
  });
  it("Adicionar amigo envia o pedido e o botão vira 'pedido enviado'", async () => {
    const asked = setup(450);
    render(
      <MemoryRouter>
        <LeaguePage />
      </MemoryRouter>,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Adicionar Leo como amigo" }),
    );
    const sent = await screen.findByRole("button", {
      name: "Pedido de amizade enviado para Leo",
    });
    expect(sent).toBeDisabled();
    expect(asked).toEqual(["u5"]);
    expect(tracked).toContainEqual({
      name: "friend_request",
      params: { from: "league" },
    });
  });
  it("quem já pediu amizade: o botão aceita; amigos ficam marcados", async () => {
    const answerFriend = vi.fn().mockResolvedValue(undefined);
    setup(450, { answerFriend });
    useInbox.setState({
      requests: [{ uid: "u1", name: "Lucas", avatar: "menina", at: 1 }],
      friends: [{ uid: "u0", name: "Ana", avatar: "menina", at: 1 }],
    });
    render(
      <MemoryRouter>
        <LeaguePage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("button", { name: "Você e Ana são amigos" }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Aceitar a amizade de Lucas" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Você e Lucas são amigos" }),
      ).toBeDisabled(),
    );
    expect(answerFriend).toHaveBeenCalledTimes(1);
    expect(tracked).toContainEqual({
      name: "friend_accept",
      params: { from: "league" },
    });
  });
});
