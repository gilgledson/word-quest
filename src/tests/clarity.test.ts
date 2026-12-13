import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let initialize: (id: string, ok: () => void) => void = () => {};

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android" },
  registerPlugin: () => ({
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
    startClarity({});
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
});
