/** Denunciar e bloquear jogador: regras do banco, caixa de entrada, perfil, listas e procura. */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FriendsPanel } from "../features/Friends";
import { InboxWatcher, useInbox } from "../features/inbox";
import { OnlineMatch } from "../features/OnlinePage";
import { PlayerProfilePage } from "../features/PlayerProfile";
import { DuelChatButton } from "../features/puzzle/DuelChat";
import { RivalsList } from "../features/Rivals";
import { afterAccountSwitch } from "../game/accountSwitch";
import { onlinePuzzles, startOnline } from "../game/online";
import {
  memoryBackend,
  setOnlineBackend,
  type OnlineBackend,
} from "../services/online";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import { canWrite } from "./regrasDoBanco";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});

const NOW = 1_000;
const face = { name: "Ana", avatar: "panda", at: NOW };
const block = { name: "Ana", at: NOW };
const gift = {
  from: "ana",
  name: "Ana",
  avatar: "panda",
  kind: "coins",
  amount: 50,
  msg: 0,
  at: NOW,
};
const room = (over = {}) => ({
  code: "QWE234",
  puzzleId: "p",
  host: { uid: "ana", name: "Ana", avatar: "panda" },
  status: "waiting",
  rev: 0,
  state: "{}",
  ...over,
});
const invited = room({ invite: { uid: "eu", name: "Gil" } });
const joined = (r: object) => ({
  ...r,
  guest: { uid: "eu", name: "Gil", avatar: "jogador" },
  status: "playing",
});

describe("bloqueio nas regras do banco", () => {
  const profiles = { eu: { name: "Gil" }, ana: { name: "Ana" } };
  const free = { profiles };
  const dbs = {
    "eu bloqueei a Ana": { profiles, blocks: { eu: { ana: block } } },
    "a Ana me bloqueou": { profiles, blocks: { ana: { eu: block } } },
  };
  it("sem bloqueio, tudo continua como antes", () => {
    expect(canWrite(free, "ana", "friendRequests/eu/ana", face)).toBe(true);
    expect(canWrite(free, "ana", "gifts/eu/presente1", gift)).toBe(true);
    expect(canWrite(free, "ana", "rooms/QWE234", invited)).toBe(true);
    expect(canWrite(free, "ana", "rooms/QWE234", room())).toBe(true);
    for (const r of [room(), invited])
      expect(
        canWrite({ rooms: { QWE234: r } }, "eu", "rooms/QWE234", joined(r)),
      ).toBe(true);
  });
  it.each(Object.entries(dbs))(
    "%s: nada de amizade, presente, convite nem entrada na sala",
    (_name, db) => {
      expect(canWrite(db, "ana", "friendRequests/eu/ana", face)).toBe(false);
      expect(canWrite(db, "ana", "gifts/eu/presente1", gift)).toBe(false);
      expect(canWrite(db, "ana", "rooms/QWE234", invited)).toBe(false);
      for (const r of [room(), invited])
        expect(
          canWrite(
            { ...db, rooms: { QWE234: r } },
            "eu",
            "rooms/QWE234",
            joined(r),
          ),
        ).toBe(false);
      // Sala aberta (sem convite) e partida que já começou seguem.
      expect(canWrite(db, "ana", "rooms/QWE234", room())).toBe(true);
      const playing = joined(room());
      expect(
        canWrite({ ...db, rooms: { QWE234: playing } }, "eu", "rooms/QWE234", {
          ...playing,
          status: "abandoned",
        }),
      ).toBe(true);
      // Tirar um pedido antigo ainda pode.
      expect(
        canWrite(
          { ...db, friendRequests: { eu: { ana: face } } },
          "ana",
          "friendRequests/eu/ana",
          null,
        ),
      ).toBe(true);
    },
  );
  it("só o dono mexe na própria lista de bloqueados", () => {
    expect(canWrite({}, "eu", "blocks/eu/ana", block)).toBe(true);
    expect(canWrite({}, "ana", "blocks/eu/ana", block)).toBe(false);
    expect(canWrite({}, "eu", "blocks/eu/eu", block)).toBe(false);
    expect(
      canWrite(dbs["eu bloqueei a Ana"], "ana", "blocks/eu/ana", null),
    ).toBe(false);
  });
  it("denúncia: em nome próprio, sobre outro, com motivo conhecido", () => {
    const row = {
      reason: "name",
      name: "Ana",
      from: "profile",
      lang: "pt",
      platform: "ios",
      at: NOW,
    };
    const to = "reports/ana/eu";
    expect(canWrite({}, "eu", to, row)).toBe(true);
    expect(canWrite({}, "outro", to, row)).toBe(false);
    expect(canWrite({}, "eu", "reports/eu/eu", row)).toBe(false);
    expect(canWrite({}, "eu", to, { ...row, reason: "x" })).toBe(false);
    expect(canWrite({}, "eu", to, { ...row, extra: 1 })).toBe(false);
    expect(canWrite({ reports: { ana: { eu: row } } }, "eu", to, null)).toBe(
      false,
    );
  });
});

const puzzle = onlinePuzzles()[0];
let mem = memoryBackend();
const seed = (patch: Partial<Player> = {}) =>
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      name: "Gil",
      tutorialDone: true,
      onlineMatches: ["ZZZ999"],
      ...patch,
    },
    ready: true,
  });
const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));
const profile = () =>
  render(
    <MemoryRouter
      initialEntries={[
        {
          pathname: "/jogador/ana",
          state: { row: { uid: "ana", name: "Ana", avatar: "panda", xp: 10 } },
        },
      ]}
    >
      <InboxWatcher />
      <Routes>
        <Route path="jogador/:uid" element={<PlayerProfilePage />} />
      </Routes>
    </MemoryRouter>,
  );
const blocked = () => usePlayer.getState().player.blocked ?? {};

beforeEach(() => {
  mem = memoryBackend();
  setOnlineBackend(mem.as("eu"));
  seed();
});
afterEach(() => {
  cleanup();
  setOnlineBackend(undefined);
  useInbox.setState({ friends: [], requests: [], challenges: [] });
});

describe("denunciar e bloquear nas telas", () => {
  const openSheet = async () => {
    profile();
    await flush();
    fireEvent.click(
      await screen.findByRole("button", { name: "Denunciar ou bloquear Ana" }),
    );
  };
  it("denuncia e bloqueia juntos: amizade desfeita e botões fora do perfil", async () => {
    await mem.as("ana").askFriend!("eu", { name: "Ana", avatar: "panda" });
    const [ask] = [...mem.requests.get("eu")!.values()];
    await mem.as("eu").answerFriend!(ask, true);
    await openSheet();
    const send = screen.getByRole("button", { name: "Enviar denúncia" });
    expect(send).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByLabelText("Nome ofensivo"));
    fireEvent.click(send);
    expect(await screen.findByText(/Denúncia enviada e jogador/)).toBeTruthy();
    expect(mem.reports.get("ana")!.get("eu")).toEqual({
      reason: "name",
      name: "Ana",
      from: "profile",
    });
    expect(mem.friendships.get("eu")!.has("ana")).toBe(false);
    expect(blocked().ana?.name).toBe("Ana");
    expect(screen.getByText("Você bloqueou este jogador.")).toBeTruthy();
    expect(screen.queryByText("Desafiar para duelo")).toBeNull();
    await expect(
      mem.as("ana").askFriend!("eu", { name: "Ana", avatar: "panda" }),
    ).rejects.toThrow();
  });
  it("só denuncia quando o jogador desmarca o bloqueio", async () => {
    await openSheet();
    fireEvent.click(screen.getByLabelText("Trapaça"));
    fireEvent.click(screen.getByLabelText("Bloquear também"));
    fireEvent.click(screen.getByRole("button", { name: "Enviar denúncia" }));
    expect(await screen.findByText(/^Denúncia enviada\. /)).toBeTruthy();
    expect(blocked().ana).toBeUndefined();
  });
  it("só bloqueia, e desbloqueia pela aba Amigos", async () => {
    await openSheet();
    fireEvent.click(screen.getByRole("button", { name: "Só bloquear" }));
    expect(await screen.findByText("Jogador bloqueado.")).toBeTruthy();
    expect(mem.reports.size).toBe(0);
    cleanup();
    render(
      <MemoryRouter>
        <FriendsPanel />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear Ana" }));
    await waitFor(() => expect(blocked().ana).toBeUndefined());
    expect(mem.blocked.get("eu")!.has("ana")).toBe(false);
    expect(screen.queryByText("Jogadores bloqueados")).toBeNull();
  });
  it("sem conexão: avisa e não finge que bloqueou", async () => {
    const down: OnlineBackend = {
      ...mem.as("eu"),
      block: () => Promise.reject(new Error("offline")),
    };
    setOnlineBackend(down);
    await openSheet();
    fireEvent.click(screen.getByRole("button", { name: "Só bloquear" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(blocked().ana).toBeUndefined();
    // A denúncia passa, o bloqueio não: diz as duas coisas.
    fireEvent.click(screen.getByLabelText("Outro motivo"));
    fireEvent.click(screen.getByRole("button", { name: "Enviar denúncia" }));
    expect(await screen.findByText(/não deu para bloquear/)).toBeTruthy();
    expect(mem.reports.get("ana")!.has("eu")).toBe(true);
  });
  it("a folha das mensagens do duelo leva à denúncia", async () => {
    render(
      <DuelChatButton
        chat={{ say: () => true, rival: { uid: "ana", name: "Ana" } }}
      />,
    );
    fireEvent.click(screen.getAllByRole("button")[0]);
    fireEvent.click(
      await screen.findByRole("button", { name: "Denunciar ou bloquear Ana" }),
    );
    fireEvent.click(screen.getByLabelText("Incomoda ou assedia"));
    fireEvent.click(screen.getByRole("button", { name: "Enviar denúncia" }));
    expect(await screen.findByText(/Denúncia enviada e/)).toBeTruthy();
    expect(mem.reports.get("ana")!.get("eu")!.from).toBe("duel");
  });
});

describe("quem foi bloqueado some", () => {
  it("a lista do servidor chega a outro aparelho e tira o que já esperava resposta", async () => {
    await mem.as("ana").askFriend!("eu", { name: "Ana", avatar: "panda" });
    await mem.as("bia").askFriend!("eu", { name: "Bia", avatar: "panda" });
    mem.blocked.set("eu", new Map([["ana", { uid: "ana", ...block }]]));
    render(<InboxWatcher />);
    await flush();
    expect(Object.keys(blocked())).toEqual(["ana"]);
    expect(useInbox.getState().requests.map((r) => r.uid)).toEqual(["bia"]);
  });
  it("não aparece nos rivais recentes", () => {
    const rival = (uid: string, name: string) => ({
      uid,
      name,
      avatar: "panda",
      at: NOW,
      w: 0,
      l: 0,
      d: 0,
      rooms: [],
    });
    seed({
      rivals: { ana: rival("ana", "Ana"), bia: rival("bia", "Bia") } as never,
      blocked: { ana: block },
    });
    render(
      <MemoryRouter>
        <RivalsList />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Ana")).toBeNull();
    expect(screen.getByText("Bia")).toBeTruthy();
  });
  it("o link da sala dele não entra na partida", async () => {
    await mem.as("ana").create({
      code: "QWE234",
      puzzleId: puzzle.id,
      grid: puzzle,
      host: { uid: "ana", name: "Ana", avatar: "panda" },
      status: "waiting",
      rev: 0,
      state: startOnline(puzzle.id, "s", puzzle),
    });
    seed({ blocked: { ana: block } });
    render(
      <MemoryRouter initialEntries={["/online/QWE234"]}>
        <Routes>
          <Route path="online/:code" element={<OnlineMatch />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/jogador que você bloqueou/)).toBeTruthy();
    expect(mem.rooms.get("QWE234")!.guest).toBeUndefined();
  });
  it("trocar de conta não leva os bloqueados da conta antiga", () => {
    seed({ blocked: { ana: block } });
    const next = afterAccountSwitch(usePlayer.getState().player, {
      tier: "bronze",
    });
    expect(next.blocked).toBeUndefined();
  });
});
