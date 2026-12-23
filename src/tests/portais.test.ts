import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isCrazyGames,
  isGameDistribution,
  isPortal,
  platform,
} from "../services/platform";
import { rewardedEnabled } from "../services/adsConfig";
import { accountFlag, pushGateEnabled } from "../services/featureFlags";
import { inviteText } from "../game/online";
import { STORE_URL, dailyShareText } from "../game/dailyShare";
import { temaIAAvailable } from "../services/temaIA";
import {
  GD_SDK_URL,
  GM_SDK_URL,
  GD_READY_TIMEOUT_MS,
  gdRewardedDriver,
  portalAdShowing as gdAdShowing,
  portalGameplay as gdGameplay,
  resetPortalAdsForTests as resetGameDistributionForTests,
  startPortalAds as startGameDistribution,
} from "../services/portalAds";

const portal = (gameId = "abc123") => {
  vi.stubEnv("VITE_PLATFORM", "gamedistribution");
  vi.stubEnv("VITE_PORTAL_GAME_ID", gameId);
};
const sdkScript = () =>
  document.querySelector<HTMLScriptElement>("#gamedistribution-jssdk");

beforeEach(() => {
  localStorage.clear();
  resetGameDistributionForTests();
  sdkScript()?.remove();
});
afterEach(() => vi.unstubAllEnvs());

describe("destino do build (GameDistribution)", () => {
  it("gamedistribution só com VITE_PLATFORM; conta como portal, não como CrazyGames", () => {
    expect(isPortal()).toBe(false);
    portal();
    expect(platform()).toBe("gamedistribution");
    expect(isGameDistribution()).toBe(true);
    expect(isCrazyGames()).toBe(false);
    expect(isPortal()).toBe(true);
  });

  it("segue as regras de portal: sem login Google, avisos, IA nem link da loja", () => {
    localStorage.setItem("wordquest.googleLink", "1");
    portal();
    expect(accountFlag("googleLink")).toBe(false);
    expect(pushGateEnabled()).toBe(false);
    expect(temaIAAvailable()).toBe(false);
    expect(inviteText("ABCD")).not.toContain("http");
    const args = {
      date: "2026-12-20",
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
    expect(dailyShareText(args)).not.toContain(STORE_URL);
  });
});

describe("SDK da GameDistribution", () => {
  it("carrega o script uma vez, com GD_OPTIONS e o id do jogo", () => {
    portal("meu-jogo");
    startGameDistribution();
    startGameDistribution();
    expect(document.querySelectorAll("#gamedistribution-jssdk")).toHaveLength(
      1,
    );
    expect(sdkScript()?.src).toBe(GD_SDK_URL);
    expect(
      (
        window as unknown as {
          GD_OPTIONS?: { gameId: string; onEvent(e: { name: string }): void };
        }
      ).GD_OPTIONS?.gameId,
    ).toBe("meu-jogo");
  });

  it("fora do portal ou sem id do jogo, não carrega nada", () => {
    startGameDistribution();
    expect(sdkScript()).toBeNull();
    portal("");
    startGameDistribution();
    expect(sdkScript()).toBeNull();
  });

  it("anúncio ao entrar na partida, só depois do SDK_READY e uma vez por entrada", () => {
    portal();
    startGameDistribution();
    const showAd = vi.fn(() => Promise.resolve());
    (window as unknown as { gdsdk?: unknown }).gdsdk = { showAd };
    gdGameplay(true); // ainda sem SDK_READY
    expect(showAd).not.toHaveBeenCalled();
    gdGameplay(false);
    (
      window as unknown as {
        GD_OPTIONS?: { gameId: string; onEvent(e: { name: string }): void };
      }
    ).GD_OPTIONS!.onEvent({ name: "SDK_READY" });
    gdGameplay(true);
    gdGameplay(true);
    expect(showAd).toHaveBeenCalledTimes(1);
    gdGameplay(false);
    gdGameplay(true);
    expect(showAd).toHaveBeenCalledTimes(2);
  });

  it("fica mudo durante o anúncio e volta no SDK_GAME_START", () => {
    portal();
    startGameDistribution();
    (
      window as unknown as {
        GD_OPTIONS?: { gameId: string; onEvent(e: { name: string }): void };
      }
    ).GD_OPTIONS!.onEvent({ name: "SDK_GAME_PAUSE" });
    expect(gdAdShowing()).toBe(true);
    (
      window as unknown as {
        GD_OPTIONS?: { gameId: string; onEvent(e: { name: string }): void };
      }
    ).GD_OPTIONS!.onEvent({ name: "SDK_GAME_START" });
    expect(gdAdShowing()).toBe(false);
  });
});

type GdWindow = {
  GD_OPTIONS?: { gameId: string; onEvent(e: { name: string }): void };
  gdsdk?: unknown;
};
const gdEvent = (name: string) =>
  (window as unknown as GdWindow).GD_OPTIONS!.onEvent({ name });

describe("vídeo premiado da GameDistribution", () => {
  it("só a GameDistribution com id do jogo liga os botões de vídeo; os outros portais não", () => {
    portal();
    expect(rewardedEnabled()).toBe(true);
    portal("");
    expect(rewardedEnabled()).toBe(false);
    vi.stubEnv("VITE_PLATFORM", "gamemonetize");
    vi.stubEnv("VITE_PORTAL_GAME_ID", "gm-1");
    expect(rewardedEnabled()).toBe(false);
    vi.stubEnv("VITE_PLATFORM", "crazygames");
    expect(rewardedEnabled()).toBe(false);
  });

  it("início espera o SDK_READY; sem ele, desiste depois do prazo", async () => {
    vi.useFakeTimers();
    try {
      portal();
      const late = gdRewardedDriver().setup();
      await vi.advanceTimersByTimeAsync(GD_READY_TIMEOUT_MS + 1);
      expect(await late).toBe(false);
      resetGameDistributionForTests();
      portal();
      const ok = gdRewardedDriver().setup();
      gdEvent("SDK_READY");
      expect(await ok).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("carrega com preloadAd('rewarded'); sem vídeo, não fica pronto", async () => {
    portal();
    const preloadAd = vi.fn(() => Promise.resolve());
    (window as unknown as GdWindow).gdsdk = { showAd: vi.fn(), preloadAd };
    const d = gdRewardedDriver();
    expect(await d.load()).toBe(true);
    expect(preloadAd).toHaveBeenCalledWith("rewarded");
    preloadAd.mockImplementationOnce(() =>
      Promise.reject(new Error("no fill")),
    );
    expect(await d.load()).toBe(false);
  });

  it("paga só com SDK_REWARDED_WATCH_COMPLETE; fechar antes não paga", async () => {
    portal();
    startGameDistribution();
    const showAd = vi.fn(async () => {
      gdEvent("SDK_GAME_PAUSE");
      gdEvent("SDK_REWARDED_WATCH_COMPLETE");
      gdEvent("SDK_GAME_START");
    });
    (window as unknown as GdWindow).gdsdk = { showAd };
    const d = gdRewardedDriver();
    expect(await d.show()).toEqual({ earned: true });
    expect(showAd).toHaveBeenCalledWith("rewarded");
    expect(gdAdShowing()).toBe(false);
    showAd.mockImplementationOnce(async () => {
      gdEvent("SDK_GAME_PAUSE");
    });
    expect(await d.show()).toEqual({ earned: false, reason: "closed_early" });
    expect(gdAdShowing()).toBe(false);
    // Sem anúncio: o SDK resolve sem abrir nada (ou rejeita).
    showAd.mockImplementationOnce(async () => {});
    expect(await d.show()).toEqual({ earned: false, reason: "no_ad" });
    showAd.mockImplementationOnce(() => Promise.reject(new Error("no fill")));
    expect(await d.show()).toEqual({ earned: false, reason: "no_ad" });
  });

  it("partida que começa durante o vídeo premiado não pede outro anúncio por cima", async () => {
    portal();
    startGameDistribution();
    gdEvent("SDK_READY");
    let finish!: () => void;
    const showAd = vi.fn((type?: string) =>
      type === "rewarded"
        ? new Promise<void>((r) => (finish = r))
        : Promise.resolve(),
    );
    (window as unknown as GdWindow).gdsdk = { showAd };
    const shown = gdRewardedDriver().show();
    gdGameplay(true);
    expect(showAd).toHaveBeenCalledTimes(1);
    finish();
    await shown;
  });
});

describe("SDK da GameMonetize (mesmo modelo)", () => {
  it("carrega o sdk.js com SDK_OPTIONS e mostra o anúncio com showBanner ao entrar na partida", () => {
    vi.stubEnv("VITE_PLATFORM", "gamemonetize");
    vi.stubEnv("VITE_PORTAL_GAME_ID", "gm-1");
    expect(isPortal()).toBe(true);
    startGameDistribution();
    const tag = document.querySelector<HTMLScriptElement>("#gamemonetize-sdk");
    expect(tag?.src).toBe(GM_SDK_URL);
    const opts = (
      window as unknown as {
        SDK_OPTIONS?: { gameId: string; onEvent(e: { name: string }): void };
      }
    ).SDK_OPTIONS;
    expect(opts?.gameId).toBe("gm-1");
    const showBanner = vi.fn();
    (window as unknown as { sdk?: unknown }).sdk = { showBanner };
    opts!.onEvent({ name: "SDK_READY" });
    gdGameplay(true);
    expect(showBanner).toHaveBeenCalledTimes(1);
    opts!.onEvent({ name: "SDK_GAME_PAUSE" });
    expect(gdAdShowing()).toBe(true);
    opts!.onEvent({ name: "SDK_GAME_START" });
    expect(gdAdShowing()).toBe(false);
    tag?.remove();
  });
});
