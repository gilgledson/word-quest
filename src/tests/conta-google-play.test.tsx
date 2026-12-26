import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initialPlayer, type Player } from "../services/repository";

const fb = vi.hoisted(() => ({
  reply: {} as Record<string, unknown>,
  signInWithCustomToken: vi.fn(async () => ({ user: { uid: "OUTRA" } })),
}));
vi.mock("firebase/auth", () => ({
  getAuth: () => ({
    authStateReady: async () => {},
    currentUser: { uid: "MINHA" },
  }),
  signInAnonymously: vi.fn(),
  signInWithCustomToken: fb.signInWithCustomToken,
}));
vi.mock("firebase/functions", () => ({
  getFunctions: () => ({}),
  httpsCallable: () => async () => ({ data: fb.reply }),
}));
vi.mock("../services/firebaseApp", () => ({ firebaseApp: () => ({}) }));

const plugin = vi.hoisted(() => ({
  status: vi.fn(),
  loadSave: vi.fn(),
  writeSave: vi.fn(),
  serverCode: vi.fn(),
  unlock: vi.fn(),
  submitScore: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: {
    getPlatform: () => "android",
    isNativePlatform: () => true,
    isPluginAvailable: () => false,
  },
  registerPlugin: () => plugin,
}));
vi.mock("../services/telemetry", async (original) => ({
  ...(await original<typeof import("../services/telemetry")>()),
  track: vi.fn(),
}));
vi.mock("../services/repository", async (original) => ({
  ...(await original<typeof import("../services/repository")>()),
  repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
}));

import { linkPlayGames } from "../services/firebaseUser";
import { PlayGamesSync } from "../features/PlayGamesCard";
import { resetLinkForTests } from "../services/accountLink";
import { usePlayer } from "../stores/player";

beforeEach(() => {
  fb.signInWithCustomToken.mockClear();
  plugin.loadSave.mockReset().mockResolvedValue({ data: "" });
  plugin.writeSave.mockReset().mockResolvedValue(undefined);
  plugin.serverCode.mockReset().mockResolvedValue({ code: "c" });
  plugin.status.mockReset().mockResolvedValue({
    configured: true,
    signedIn: true,
    name: "Play",
  });
  resetLinkForTests();
});
afterEach(cleanup);

describe("Play Games não troca uma conta com Google", () => {
  it("servidor antigo manda token de outra conta: o app recusa a troca", async () => {
    fb.reply = { uid: "OUTRA", token: "t" };
    expect(await linkPlayGames("c", { allowSwitch: false })).toBe("conflict");
    expect(fb.signInWithCustomToken).not.toHaveBeenCalled();
  });
  it("servidor novo responde conflito", async () => {
    fb.reply = { uid: "MINHA", conflict: true };
    expect(await linkPlayGames("c", { allowSwitch: false })).toBe("conflict");
  });
  it("conta sem Google: troca como sempre", async () => {
    fb.reply = { uid: "OUTRA", token: "t" };
    const r = await linkPlayGames("c", { allowSwitch: true });
    expect(r).toMatchObject({ to: "OUTRA" });
    expect(fb.signInWithCustomToken).toHaveBeenCalled();
  });
});

describe("Jogos salvos do Play Games com conta Google", () => {
  const withGoogle = (p: Partial<Player> = {}) =>
    usePlayer.setState({
      ready: true,
      player: {
        ...initialPlayer,
        account: { uid: "MINHA", google: { email: "x@y" }, at: 1 },
        ...p,
      },
    });

  it("Play Games de outro jogador: não lê nem grava os Jogos salvos", async () => {
    fb.reply = { uid: "MINHA", conflict: true };
    withGoogle({ coins: 10 });
    await act(async () => {
      render(<PlayGamesSync />);
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(plugin.loadSave).not.toHaveBeenCalled();
    expect(plugin.writeSave).not.toHaveBeenCalled();
  });

  it("Play Games da mesma conta: junta como sempre", async () => {
    fb.reply = { uid: "MINHA" };
    withGoogle();
    await act(async () => {
      render(<PlayGamesSync />);
    });
    await vi.waitFor(() => expect(plugin.loadSave).toHaveBeenCalled());
  });

  it("sem Google: lê na hora, sem esperar a ligação (comportamento de sempre)", async () => {
    usePlayer.setState({ ready: true, player: { ...initialPlayer } });
    await act(async () => {
      render(<PlayGamesSync />);
    });
    await vi.waitFor(() => expect(plugin.loadSave).toHaveBeenCalled());
    expect(plugin.serverCode).not.toHaveBeenCalled(); // a ligação só vem depois (LINK_DELAY)
  });
});
