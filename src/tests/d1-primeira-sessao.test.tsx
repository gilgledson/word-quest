import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { economy } from "../game/engine/types";
import { levels } from "../data/catalog";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

/**
 * D1 (25/12/2026): primeiro duelo de 4 rodadas, "Volte amanhã!" com o lembrete na vitória, a
 * Aventura como botão principal até a 3ª fase vencida e uma tela de presente por abertura.
 */
const sent = vi.hoisted(() => ({
  events: [] as { name: string; params?: object }[],
  native: true,
  ask: true,
}));
vi.mock("../services/telemetry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/telemetry")>()),
  track: (name: string, params?: object) => sent.events.push({ name, params }),
}));
vi.mock("../services/reminders", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/reminders")>()),
  remindersSupported: () => sent.native,
  askReminderPermission: vi.fn(async () => sent.ask),
}));
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
afterEach(() => {
  cleanup();
  sent.events.length = 0;
  sent.native = true;
});

const fresh = (extra: object = {}) =>
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), ...extra },
    ready: true,
  });

describe("primeiro duelo", () => {
  it("tem 4 rodadas", () => {
    expect(economy.firstDuelRounds).toBe(4);
  });
});

describe("Volte amanhã! (lembrete na vitória)", () => {
  it("oferece o lembrete com as moedas de amanhã; Sim liga os lembretes", async () => {
    const { ReminderNudge } = await import("../features/puzzle/ReminderNudge");
    fresh();
    render(<ReminderNudge />);
    expect(screen.getByText("Volte amanhã!")).toBeInTheDocument();
    expect(screen.getByText(/Amanhã tem \+\d+ moedas/)).toBeInTheDocument();
    expect(sent.events).toContainEqual({
      name: "reminder_ask_shown",
      params: { from: "vitoria" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sim, me avise" }));
    await vi.waitFor(() =>
      expect(usePlayer.getState().player.reminders).toBe(true),
    );
    expect(screen.queryByText("Volte amanhã!")).toBeNull();
  });
  it("Agora não guarda a resposta e não pergunta de novo", async () => {
    const { ReminderNudge } = await import("../features/puzzle/ReminderNudge");
    fresh();
    render(<ReminderNudge />);
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    await vi.waitFor(() =>
      expect(usePlayer.getState().player.reminders).toBe(false),
    );
    cleanup();
    render(<ReminderNudge />);
    expect(screen.queryByText("Volte amanhã!")).toBeNull();
  });
  it("fora do app (navegador e portais) não aparece", async () => {
    const { ReminderNudge } = await import("../features/puzzle/ReminderNudge");
    sent.native = false;
    fresh();
    render(<ReminderNudge />);
    expect(screen.queryByText("Volte amanhã!")).toBeNull();
  });
});

describe("tela inicial: Aventura em destaque até a 3ª fase vencida", () => {
  const firstOrder = async (wins: number) => {
    const { memoryBackend, setOnlineBackend } =
      await import("../services/online");
    setOnlineBackend(memoryBackend().as("eu"));
    const { Home } = await import("../features/pages");
    fresh({
      tutorialDone: true,
      stars: Object.fromEntries(levels.slice(0, wins).map((l) => [l.id, 1])),
    });
    const { container } = render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const cards = [...container.querySelectorAll(".duel-card, .world-card")];
    setOnlineBackend(undefined);
    return cards[0]?.className ?? "";
  };
  it("com 1 ou 2 fases vencidas o primeiro cartão é o da Aventura", async () => {
    expect(await firstOrder(1)).toMatch(/world-card/);
    cleanup();
    expect(await firstOrder(2)).toMatch(/world-card/);
  });
  it("da 3ª fase vencida em diante, o duelo online sobe", async () => {
    expect(await firstOrder(3)).toMatch(/duel-card/);
  });
});

describe("uma tela de presente por abertura", () => {
  it("pegar a recompensa diária marca a abertura; uma nova abertura limpa", async () => {
    const { markDailyClaimed, dailyClaimedThisOpen, resetOpenFlags } =
      await import("../features/openFlags");
    resetOpenFlags();
    expect(dailyClaimedThisOpen()).toBe(false);
    markDailyClaimed();
    expect(dailyClaimedThisOpen()).toBe(true);
    resetOpenFlags();
    expect(dailyClaimedThisOpen()).toBe(false);
  });
});
