import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const m = vi.hoisted(() => ({
  state: "prompt" as string,
  ask: vi.fn(async () => true),
  flag: true,
}));
vi.mock("../services/push", () => ({
  pushState: async () => m.state,
  askDuelPush: m.ask,
  pushSupported: () => true,
}));
vi.mock("../services/featureFlags", () => ({ pushGateEnabled: () => m.flag }));
vi.mock("../services/telemetry", () => ({ track: vi.fn() }));

import { DuelPushRoute, duelPushBlocked } from "../features/DuelPushGate";
import { usePlayer } from "../stores/player";

function renderRoute(exemptFirst = false) {
  return render(
    <MemoryRouter initialEntries={["/duelo"]}>
      <Routes>
        <Route
          path="/duelo"
          element={
            <DuelPushRoute from="busca" bot="/bot" exemptFirst={exemptFirst}>
              <p>partida com pessoas</p>
            </DuelPushRoute>
          }
        />
        <Route path="/bot" element={<p>contra o computador</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("avisos obrigatórios no duelo por turnos", () => {
  afterEach(cleanup);
  beforeEach(() => {
    m.state = "prompt";
    m.flag = true;
    m.ask.mockReset();
    m.ask.mockResolvedValue(true);
    usePlayer.setState((s) => ({
      player: { ...s.player, botRooms: { X: {} as never }, onlineMatches: [] },
    }));
  });

  it("com a permissão dada (ou fora do Android) entra direto", async () => {
    m.state = "granted";
    expect(await duelPushBlocked()).toBe(false);
    m.state = "unsupported";
    expect(await duelPushBlocked()).toBe(false);
    renderRoute();
    expect(await screen.findByText("partida com pessoas")).toBeTruthy();
  });

  it("sem permissão mostra a tela; Ativar avisos libera a partida", async () => {
    renderRoute();
    fireEvent.click(await screen.findByText("Ativar avisos"));
    expect(await screen.findByText("partida com pessoas")).toBeTruthy();
    expect(m.ask).toHaveBeenCalledWith("busca");
  });

  it("recusou: mostra o caminho nas configurações e não entra", async () => {
    m.ask.mockResolvedValue(false);
    renderRoute();
    fireEvent.click(await screen.findByText("Ativar avisos"));
    expect(await screen.findByText("Os avisos estão desligados")).toBeTruthy();
    expect(screen.queryByText("partida com pessoas")).toBeNull();
  });

  it("Jogar contra o computador leva à partida sem pessoas", async () => {
    renderRoute();
    fireEvent.click(await screen.findByText("Jogar contra o computador"));
    expect(await screen.findByText("contra o computador")).toBeTruthy();
  });

  it("o 1º duelo da vida passa sem a trava na busca", async () => {
    usePlayer.setState((s) => ({
      player: { ...s.player, botRooms: {}, onlineMatches: [] },
    }));
    expect(await duelPushBlocked(true)).toBe(false);
    expect(await duelPushBlocked(false)).toBe(true);
  });

  it("a trava desligada no conteúdo não barra ninguém", async () => {
    m.flag = false;
    expect(await duelPushBlocked()).toBe(false);
    renderRoute();
    await waitFor(() =>
      expect(screen.getByText("partida com pessoas")).toBeTruthy(),
    );
  });
});
