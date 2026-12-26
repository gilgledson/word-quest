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

  it("os textos do iPhone não citam a Play Store nem o Android", async () => {
    const { onlineErrorText, UnverifiedError } =
      await import("../services/online");
    expect(onlineErrorText(new UnverifiedError(true))).toMatch(/App Store/);
    const { giftT } = await import("../i18n/player");
    const { dailyRankT } = await import("../i18n/screens");
    for (const text of [giftT.notOnIos, dailyRankT.noPlayIos])
      expect(text).not.toMatch(/Play|Android|Google/);
    env.platform = "android";
    expect(onlineErrorText(new UnverifiedError(true))).toMatch(/Play Store/);
  });

  it("o resultado do diário leva o site, não a Play Store", async () => {
    const { dailyShareText, SITE_URL, STORE_URL } =
      await import("../game/dailyShare");
    const args = {
      date: "2026-12-26",
      session: {
        owners: { a: "p", b: "ai" },
        locked: ["a", "b"],
        scores: { p: 10, ai: 8 },
        hinted: [],
        misses: 0,
      },
      rival: "Lia",
      streak: 1,
    } as unknown as Parameters<typeof dailyShareText>[0];
    expect(dailyShareText(args)).toContain(SITE_URL);
    expect(dailyShareText(args)).not.toContain(STORE_URL);
  });

  it("Avaliar o jogo só aparece no iPhone depois de publicado na App Store", async () => {
    const { canRateInStore } = await import("../services/review");
    const { APP_STORE_ID } = await import("../services/ios");
    expect(canRateInStore()).toBe(APP_STORE_ID !== "");
    env.platform = "android";
    expect(canRateInStore()).toBe(true);
    env.platform = "web";
    expect(canRateInStore()).toBe(false);
  });
});
