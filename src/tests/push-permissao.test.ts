import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => {
  const perm = { receive: "prompt" as string };
  return {
    perm,
    requestPermissions: vi.fn(async () => {
      perm.receive = "granted";
      return { ...perm };
    }),
    register: vi.fn(async () => {}),
    createChannel: vi.fn(async () => {}),
  };
});
const { perm, requestPermissions, register } = m;
vi.mock("@capacitor/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@capacitor/core")>()),
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true },
}));
vi.mock("@capacitor/push-notifications", () => ({
  PushNotifications: {
    checkPermissions: vi.fn(async () => ({ ...m.perm })),
    requestPermissions: m.requestPermissions,
    createChannel: m.createChannel,
    addListener: vi.fn(async () => ({ remove: () => {} })),
    register: m.register,
  },
}));
const track = vi.hoisted(() => vi.fn());
vi.mock("../services/telemetry", () => ({ track }));

describe("permissão de avisos no celular", () => {
  beforeEach(() => {
    vi.resetModules();
    perm.receive = "prompt";
    requestPermissions.mockClear();
    register.mockClear();
  });

  it("o estado da permissão vira prompt, granted ou denied", async () => {
    const { pushState } = await import("../services/push");
    expect(await pushState()).toBe("prompt");
    perm.receive = "prompt-with-rationale";
    expect(await pushState()).toBe("prompt");
    perm.receive = "denied";
    expect(await pushState()).toBe("denied");
    perm.receive = "granted";
    expect(await pushState()).toBe("granted");
  });

  it("no iPhone não existe canal de avisos: o aparelho é registrado mesmo assim", async () => {
    perm.receive = "granted";
    m.createChannel.mockRejectedValueOnce(new Error("Not available on iOS"));
    const { enableDuelPush } = await import("../services/push");
    await enableDuelPush({ ask: false });
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("renovar sem pedir não mostra a janela; pedir depois mostra", async () => {
    const { enableDuelPush } = await import("../services/push");
    // Ao abrir: só renova; sem permissão ainda, não mostra a janela.
    await enableDuelPush({ ask: false });
    expect(requestPermissions).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
    // Depois, "Ativar avisos" (ou pedir amizade): a janela aparece.
    await enableDuelPush({ ask: true });
    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalled();
  });

  it("o pedido leva onde aconteceu (criar, entrar, busca, construtor)", async () => {
    track.mockClear();
    const { enableDuelPush } = await import("../services/push");
    await enableDuelPush({ ask: true, from: "busca" });
    expect(track).toHaveBeenCalledWith("push_permission_asked", {
      from: "busca",
    });
    expect(track).toHaveBeenCalledWith("push_permission", {
      granted: true,
      from: "busca",
    });
  });

  it("com a permissão já dada, não pede de novo", async () => {
    perm.receive = "granted";
    const { enableDuelPush } = await import("../services/push");
    await enableDuelPush({ ask: true, from: "criar" });
    expect(requestPermissions).not.toHaveBeenCalled();
    expect(register).toHaveBeenCalled();
  });
});
