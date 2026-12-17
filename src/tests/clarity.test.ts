import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let initialize: (id: string, ok: () => void) => void = () => {};
let robot = false;

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => false },
  registerPlugin: () => ({
    isRobot: () => Promise.resolve({ robot }),
    screen: ({ name }: { name: string }) => (
      calls.push(`screen:${name}`),
      Promise.resolve()
    ),
    event: ({ name }: { name: string }) => (
      calls.push(`event:${name}`),
      Promise.resolve()
    ),
  }),
}));

describe("Clarity: telas sem abrir páginas novas", () => {
  beforeEach(() => {
    calls.length = 0;
    (globalThis as Record<string, unknown>).device = {};
    (globalThis as Record<string, unknown>).ClarityPlugin = {
      initialize: (id: string, ok: () => void) => initialize(id, ok),
      setCustomTag: () => {},
      LogLevel: { None: "None", Verbose: "Verbose" },
    };
  });

  it("troca de tela vira evento tela_<nome>, uma vez por troca, e nunca setCurrentScreenName", async () => {
    const { startClarity, clarityScreen } = await import("../services/clarity");
    let ready = () => {};
    initialize = (_id, ok) => (ready = ok);
    clarityScreen("home"); // antes de iniciar: guardada
    await startClarity({});
    ready();
    clarityScreen("home");
    clarityScreen("loja");
    clarityScreen("loja");
    clarityScreen("tutorial_1_palavra");
    expect(calls).toEqual([
      "event:tela_home",
      "event:tela_loja",
      "event:tela_tutorial_1_palavra",
    ]);
  });

  it("marcos do funil de compra também vão ao Clarity; eventos comuns não", async () => {
    const { startClarity } = await import("../services/clarity");
    const { track } = await import("../services/telemetry");
    initialize = (_id, ok) => ok();
    await startClarity({});
    calls.length = 0;
    track("coins_packs_open", { source: "loja" });
    track("coins_purchase_start", { product: "moedas_400" });
    track("coins_purchase_cancel", { reason: "user" });
    track("plus_paywall_shown", { source: "loja" });
    track("coins_flow", { delta: 30 });
    track("screen_view");
    expect(calls).toEqual([
      "event:coins_packs_open",
      "event:coins_purchase_start",
      "event:coins_purchase_cancel",
      "event:plus_paywall_shown",
    ]);
  });

  it("robô da Play (Firebase Test Lab): o Clarity não liga", async () => {
    vi.resetModules();
    robot = true;
    let started = false;
    initialize = () => (started = true);
    const { startClarity } = await import("../services/clarity");
    await startClarity({});
    expect(started).toBe(false);
    robot = false;
  });
});
