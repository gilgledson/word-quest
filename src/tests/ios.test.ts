import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ platform: "ios" }));
const fb = vi.hoisted(() => ({
  getAuth: vi.fn(() => "comum"),
  initializeAuth: vi.fn(() => "ios"),
}));
const updater = vi.hoisted(() => ({
  current: vi.fn(async () => ({ bundle: { id: "builtin" }, native: "1.0" })),
  download: vi.fn(),
  next: vi.fn(),
}));
vi.mock("@capacitor/core", async (original) => ({
  ...(await original<typeof import("@capacitor/core")>()),
  Capacitor: {
    getPlatform: () => env.platform,
    isNativePlatform: () => env.platform !== "web",
    isPluginAvailable: () => false,
  },
}));
vi.mock("firebase/auth", () => ({
  ...fb,
  indexedDBLocalPersistence: "indexedDB",
}));
vi.mock("@capgo/capacitor-updater", () => ({ CapacitorUpdater: updater }));

describe("app no iOS", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    env.platform = "ios";
  });

  it("inicia o login do Firebase uma vez, sem o getAuth comum", async () => {
    const { firebaseAuth } = await import("../services/firebaseAuth");
    const app = {} as never;
    expect(firebaseAuth(app)).toBe("ios");
    expect(firebaseAuth(app)).toBe("ios");
    expect(fb.initializeAuth).toHaveBeenCalledTimes(1);
    expect(fb.initializeAuth).toHaveBeenCalledWith(app, {
      persistence: "indexedDB",
    });
    expect(fb.getAuth).not.toHaveBeenCalled();
  });

  it("no Android continua o getAuth comum", async () => {
    env.platform = "android";
    const { firebaseAuth } = await import("../services/firebaseAuth");
    expect(firebaseAuth({} as never)).toBe("comum");
    expect(fb.initializeAuth).not.toHaveBeenCalled();
  });

  it("a versão 1.0 do iOS não conta como versão antiga da Play", async () => {
    const { nativeVersion } = await import("../services/nativeVersion");
    expect(await nativeVersion()).toBeUndefined();
  });

  it("não baixa os pacotes ao vivo do Android", async () => {
    const { checkLiveUpdate } = await import("../services/liveUpdate");
    const fetcher = vi.fn();
    expect(await checkLiveUpdate(fetcher as never)).toBe("current");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
