import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messageFor, teamMessageText } from "../../functions/lib.js";
import { InboxWatcher, useInbox } from "../features/inbox";
import { NotificationsButton } from "../features/Notifications";
import {
  memoryBackend,
  setOnlineBackend,
  teamMessageOf,
} from "../services/online";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});

const msg = {
  id: "resposta-sugestao-1",
  title: "¡Gracias por tu sugerencia!",
  body: "Estamos revisando las pistas en español.\nPronto habrá novedades.",
  at: 1,
};

describe("mensagem da equipe (servidor e banco)", () => {
  it("a notificação usa o texto livre; sem título ou texto não avisa", () => {
    expect(teamMessageText({ title: " Oi ", body: "Tudo bem?" })).toEqual({
      title: "Oi",
      body: "Tudo bem?",
    });
    expect(teamMessageText({ title: "Oi" })).toBeNull();
    expect(teamMessageText(null)).toBeNull();
    expect(
      teamMessageText({ title: "a", body: "b".repeat(500) })!.body,
    ).toHaveLength(200);
    // Os avisos de sempre continuam com o texto fixo de cada tipo.
    expect(
      messageFor({ uid: "x", kind: "gift", code: "p", rival: "Bia" }, "pt")
        .title,
    ).toBe("Bia te mandou um presente! 🎁");
  });
  it("o app valida o que veio do banco", () => {
    expect(teamMessageOf("a", { title: "T", body: "B", at: 5 })).toEqual({
      id: "a",
      title: "T",
      body: "B",
      at: 5,
    });
    expect(teamMessageOf("a", { title: "T" })).toBeNull();
    expect(teamMessageOf("a", "texto")).toBeNull();
    expect(
      teamMessageOf("a", { title: "T", body: "x".repeat(900) })!.body,
    ).toHaveLength(600);
  });
  it("só o jogador lê, e ele só pode apagar (quem grava é o dono, pelo CLI)", () => {
    const rules = JSON.parse(readFileSync("database.rules.json", "utf8"));
    const box = rules.rules.teamMessages.$uid;
    expect(box[".read"]).toBe("auth != null && auth.uid === $uid");
    expect(box.$id[".write"]).toBe(
      "auth != null && auth.uid === $uid && data.exists() && !newData.exists()",
    );
  });
});

describe("mensagem da equipe (sino)", () => {
  let mem: ReturnType<typeof memoryBackend>;
  beforeEach(() => {
    mem = memoryBackend();
    useInbox.setState({
      challenges: [],
      requests: [],
      friends: [],
      gifts: [],
      team: [],
    });
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        name: "Ana",
        tutorialDone: true,
        tourDone: true,
        animations: false,
        sound: false,
        // Sem liga nem duelo online: só mandou uma sugestão.
        feedbackSent: "2026-12-17T20:00:00.000Z",
      },
      ready: true,
    });
  });
  afterEach(() => {
    cleanup();
    setOnlineBackend(undefined);
  });
  const app = () =>
    render(
      <MemoryRouter>
        <InboxWatcher />
        <NotificationsButton />
      </MemoryRouter>,
    );

  it("quem mandou sugestão vê o sino com a mensagem e fecha com Entendido", async () => {
    mem.sendTeamMessage("ana", msg);
    setOnlineBackend(mem.as("ana"));
    app();
    const bell = await screen.findByRole("button", {
      name: "Notificações: 1 novidade",
    });
    fireEvent.click(bell);
    expect(
      screen.getByText("Mensagem da equipe WordQuest"),
    ).toBeInTheDocument();
    expect(screen.getByText(msg.title)).toBeInTheDocument();
    expect(
      screen.getByText(/Estamos revisando las pistas/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    await vi.waitFor(() =>
      expect(screen.queryByText(msg.title)).not.toBeInTheDocument(),
    );
    expect(useInbox.getState().team).toEqual([]);
    expect(screen.getByText(/Nada novo por aqui/)).toBeInTheDocument();
  });

  it("sem sugestão, liga ou duelo, o sino não aparece", async () => {
    usePlayer.setState((s) => ({
      player: { ...s.player, feedbackSent: undefined },
    }));
    mem.sendTeamMessage("ana", msg);
    setOnlineBackend(mem.as("ana"));
    app();
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("button", { name: /Notificações/ })).toBeNull();
  });

  it("mensagem que chega com o app aberto aparece na hora", async () => {
    setOnlineBackend(mem.as("ana"));
    app();
    await screen.findByRole("button", { name: "Notificações" });
    mem.sendTeamMessage("ana", msg);
    expect(
      await screen.findByRole("button", { name: "Notificações: 1 novidade" }),
    ).toBeInTheDocument();
  });
});
