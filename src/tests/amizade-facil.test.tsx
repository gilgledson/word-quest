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
  rivalsOf,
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

describe("rivais da liga", () => {
  const rows = (xp: number) => standings(group(xp), "me", player(xp));

  it("os três mais perto do jogador, na ordem do ranking, e quem está logo à frente", () => {
    // 450 XP: Ana, Lucas, Bia, Rafa (500) na frente; Duda (400), Leo, Carol atrás. No empate de
    // distância (Bia e Leo), fica quem está à frente: é quem dá para alcançar.
    const view = rivalsOf(rows(450))!;
    expect(view.rank).toBe(5);
    expect(view.rivals.map((r) => r.name)).toEqual(["Bia", "Rafa", "Duda"]);
    expect(view.ahead).toMatchObject({ row: { name: "Rafa" }, xp: 50 });
    expect(view.passed).toBeUndefined();
  });
  it("quem estava atrás e agora está à frente passou o jogador", () => {
    const view = rivalsOf(rows(450), ["u2", "u3", "u4"])!;
    expect(view.passed?.name).toBe("Rafa");
  });
  it("líder do grupo: os três logo atrás, sem ninguém à frente", () => {
    const view = rivalsOf(rows(900))!;
    expect(view.rank).toBe(1);
    expect(view.rivals.map((r) => r.name)).toEqual(["Ana", "Lucas", "Bia"]);
    expect(view.ahead).toBeUndefined();
  });
  it("sem a linha do jogador, nada", () => {
    expect(rivalsOf(standings(group(0).slice(0, 3), "me", player(0)))).toBe(
      undefined,
    );
  });

  it("card na tela inicial: destaque de quem passou e Desafiar leva ao duelo com ele", async () => {
    setup(450);
    localStorage.setItem(
      "wq-league-behind",
      JSON.stringify({ week, uids: ["u3", "u4"] }),
    );
    await refreshLeague();
    render(
      <MemoryRouter>
        <LeagueHomeCard />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Rafa passou você na liga! Desafiar?"),
    ).toBeInTheDocument();
    const challenge = screen.getByRole("link", {
      name: "Desafiar Rafa para um duelo",
    });
    expect(challenge).toHaveAttribute(
      "href",
      "/online/nova?desafio=u3&nome=Rafa",
    );
    fireEvent.click(challenge);
    expect(tracked).toContainEqual({
      name: "home_rival_challenge",
      params: { passed: 1 },
    });
    // Guardou quem está atrás agora, para a próxima abertura.
    expect(JSON.parse(localStorage.getItem("wq-league-behind")!).uids).toEqual([
      "u4",
      "u5",
      "u6",
    ]);
  });
  it("sem lugar na liga, o card da liga fica sem rivais", () => {
    usePlayer.setState({
      player: { ...player(0), league: undefined },
      ready: true,
    });
    const { container } = render(
      <MemoryRouter>
        <LeagueHomeCard />
      </MemoryRouter>,
    );
    expect(container.querySelector(".league-card")).not.toBeNull();
    expect(screen.queryByText("Rivais da sua liga")).toBeNull();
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
