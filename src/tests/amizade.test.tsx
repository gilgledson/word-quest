import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FRIENDS_ROUTE,
  FRIEND_REQUESTS_PER_DAY,
  friendLinkAction,
  messageFor,
} from "../../functions/lib.js";
import { InboxWatcher, useInbox } from "../features/inbox";
import { NotificationsButton } from "../features/Notifications";
import { PlayerProfilePage } from "../features/PlayerProfile";
import { Profile } from "../features/pages";
import { setLeagueBackend } from "../services/league";
import { memoryBackend, setOnlineBackend } from "../services/online";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("amizade (Cloud Functions)", () => {
  it("quem aceita grava o próprio lado; a Function copia o do outro, sem eco", () => {
    expect(friendLinkAction(null, { name: "Bia" }, false)).toBe("mirror");
    // A cópia feita pela Function dispara de novo, mas o outro lado já existe.
    expect(friendLinkAction(null, { name: "Gil" }, true)).toBe("none");
    expect(friendLinkAction({ name: "Bia" }, null, true)).toBe("unmirror");
    expect(friendLinkAction({ name: "Bia" }, null, false)).toBe("none");
    expect(FRIEND_REQUESTS_PER_DAY).toBe(20);
    expect(FRIENDS_ROUTE).toBe("/profile?aba=amigos");
  });
  it("avisos de amizade nos três idiomas", () => {
    const req = {
      uid: "x",
      kind: "friendRequest" as const,
      code: "a",
      rival: "Priya",
    };
    expect(messageFor(req, "pt").title).toBe(
      "Priya quer ser seu amigo no WordQuest",
    );
    expect(messageFor(req, "es").title).toBe(
      "Priya quiere ser tu amigo en WordQuest",
    );
    expect(messageFor({ ...req, kind: "friendAccepted" }, "en").title).toBe(
      "Priya accepted your friend request!",
    );
  });
});

describe("amizade (servidor em memória)", () => {
  it("pedir, aceitar e desfazer mantêm os dois lados iguais", async () => {
    const mem = memoryBackend();
    const gil = mem.as("gil");
    const bia = mem.as("bia");
    await gil.askFriend!("bia", { name: "Gil", avatar: "jogador" });
    expect(await gil.friendStatus!("bia")).toBe("sent");
    expect(await bia.friendStatus!("gil")).toBe("received");
    const [request] = [...mem.requests.get("bia")!.values()];
    await bia.answerFriend!(request, true, { name: "Bia", avatar: "panda" });
    expect(await gil.friendStatus!("bia")).toBe("friend");
    expect(await bia.friendStatus!("gil")).toBe("friend");
    expect(mem.friendships.get("gil")!.get("bia")?.name).toBe("Bia");
    await gil.unfriend!("bia");
    expect(await bia.friendStatus!("gil")).toBe("none");
  });
  it("recusar só apaga o pedido", async () => {
    const mem = memoryBackend();
    await mem.as("gil").askFriend!("bia", { name: "Gil", avatar: "jogador" });
    const [request] = [...mem.requests.get("bia")!.values()];
    await mem.as("bia").answerFriend!(request, false);
    expect(await mem.as("gil").friendStatus!("bia")).toBe("none");
  });
});

describe("amizade (telas)", () => {
  let mem: ReturnType<typeof memoryBackend>;
  beforeEach(() => {
    mem = memoryBackend();
    useInbox.setState({ challenges: [], requests: [], friends: [] });
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        name: "Gil",
        tutorialDone: true,
        tourDone: true,
        animations: false,
        sound: false,
        leagueTier: "bronze",
      },
      ready: true,
    });
  });
  afterEach(() => {
    cleanup();
    setOnlineBackend(undefined);
    setLeagueBackend(undefined);
  });
  const app = (path: string, state?: unknown) =>
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: path.split("?")[0],
            search: path.includes("?") ? `?${path.split("?")[1]}` : "",
            state,
          },
        ]}
      >
        <InboxWatcher />
        <NotificationsButton />
        <Routes>
          <Route path="/" element={<p>início</p>} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/jogador/:uid" element={<PlayerProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );

  it("no perfil de outro jogador, Adicionar amigo vira Pedido enviado com o aviso", async () => {
    setOnlineBackend(mem.as("gil"));
    app("/jogador/bia", {
      row: { uid: "bia", name: "Bia", avatar: "panda", xp: 10, at: 1 },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: /Adicionar amigo/ }),
    );
    expect(
      await screen.findByRole("button", { name: /Pedido enviado/ }),
    ).toBeDisabled();
    expect(screen.getByText("Bia vai receber um aviso.")).toBeInTheDocument();
    expect(mem.requests.get("bia")?.get("gil")?.name).toBe("Gil");
  });

  it("o pedido aparece no sino; aceitar põe o amigo na aba Amigos com Desafiar", async () => {
    await mem.as("bia").askFriend!("gil", { name: "Bia", avatar: "panda" });
    setOnlineBackend(mem.as("gil"));
    app("/");
    fireEvent.click(
      await screen.findByRole("button", { name: "Notificações: 1 novidade" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Aceitar a amizade de Bia" }),
    );
    await flush();
    expect(mem.friendships.get("gil")?.has("bia")).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Ver amigos" }));
    expect(
      await screen.findByRole("link", { name: "Desafiar Bia para um duelo" }),
    ).toHaveAttribute("href", "/online/nova?desafio=bia&nome=Bia");
    // Quem o próprio jogador aceitou não vira novidade no sino.
    expect(
      screen.getByRole("button", { name: "Notificações" }),
    ).toBeInTheDocument();
  });

  it("quem aceitou o pedido do jogador aparece como novidade até o painel fechar", async () => {
    await mem.as("gil").askFriend!("bia", { name: "Gil", avatar: "jogador" });
    const [request] = [...mem.requests.get("bia")!.values()];
    await mem.as("bia").answerFriend!(request, true, {
      name: "Bia",
      avatar: "panda",
    });
    setOnlineBackend(mem.as("gil"));
    app("/");
    fireEvent.click(
      await screen.findByRole("button", { name: "Notificações: 1 novidade" }),
    );
    expect(
      screen.getByLabelText("Bia aceitou seu pedido de amizade"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Fechar as notificações" }),
    );
    expect(
      await screen.findByRole("button", { name: "Notificações" }),
    ).toBeInTheDocument();
    expect(usePlayer.getState().player.friendsSeen).toEqual(["bia"]);
  });
});
