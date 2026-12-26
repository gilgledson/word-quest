import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPlayKovo, isPortal, isSealedPortal } from "../services/platform";
import {
  INTERSTITIAL_GAP_MS,
  initPlayKovo,
  playkovoGameplay,
  playkovoGameReady,
  playkovoRewardedDriver,
  resetPlayKovoForTests,
} from "../services/playkovo";
import { isGamePaused, resyncGamePause } from "../services/gamePause";
import { interstitialEnabled, rewardedEnabled } from "../services/adsConfig";
import { holdMusic } from "../services/music";

vi.mock("../services/music", () => ({ holdMusic: vi.fn() }));

type Opts = {
  placement: string;
  onClose?: () => void;
  onReward?: () => void;
  onError?: () => void;
};
function fakePlayKovo() {
  const handlers: Record<string, (d?: { muted?: boolean }) => void> = {};
  const sdk = {
    init: vi.fn(() => Promise.resolve({ localPreview: false })),
    on: vi.fn((e: string, fn: (d?: { muted?: boolean }) => void) => {
      handlers[e] = fn;
    }),
    loadingStart: vi.fn(),
    loadingFinished: vi.fn(),
    gameplayStart: vi.fn(),
    gameplayStop: vi.fn(),
    showInterstitial: vi.fn((o: Opts) => {
      o.onClose?.();
      return Promise.resolve();
    }),
    showRewarded: vi.fn((o: Opts) => {
      o.onReward?.();
      return Promise.resolve();
    }),
  };
  (window as unknown as { PlayKovoSDK: unknown }).PlayKovoSDK = sdk;
  return { sdk, handlers };
}

beforeEach(() => {
  vi.useRealTimers();
  resetPlayKovoForTests();
  vi.stubEnv("VITE_PLATFORM", "playkovo");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  delete (window as unknown as { PlayKovoSDK?: unknown }).PlayKovoSDK;
});

describe("PlayKovo", () => {
  it("é portal fechado, só roda no build dele e tem vídeo premiado do SDK", () => {
    expect(isPlayKovo()).toBe(true);
    expect(isPortal()).toBe(true);
    expect(isSealedPortal()).toBe(true);
    expect(rewardedEnabled()).toBe(true);
    // O anúncio entre partidas é o do SDK deles, não o do app.
    expect(interstitialEnabled()).toBe(false);
    vi.stubEnv("VITE_PLATFORM", "");
    expect(isPlayKovo()).toBe(false);
  });

  it("inicia o SDK uma vez, assina pausa/som e avisa o carregamento", async () => {
    const { sdk } = fakePlayKovo();
    initPlayKovo();
    initPlayKovo();
    await Promise.resolve();
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.loadingStart).toHaveBeenCalledTimes(1);
    expect(sdk.on.mock.calls.map((c) => c[0])).toEqual([
      "pause",
      "resume",
      "audio",
    ]);
    playkovoGameReady();
    expect(sdk.loadingFinished).toHaveBeenCalledTimes(1);
  });

  it("pausa e volta quando o PlayKovo pede; som desligado só cala", () => {
    const { handlers } = fakePlayKovo();
    initPlayKovo();
    handlers.pause();
    expect(isGamePaused()).toBe(true);
    expect(holdMusic).toHaveBeenLastCalledWith(true);
    handlers.resume();
    expect(isGamePaused()).toBe(false);
    handlers.audio({ muted: true });
    expect(isGamePaused()).toBe(false);
    expect(holdMusic).toHaveBeenLastCalledWith(true);
    handlers.audio({ muted: false });
    expect(holdMusic).toHaveBeenLastCalledWith(false);
  });

  it("um toque na película solta a pausa que ficou presa", () => {
    const { handlers } = fakePlayKovo();
    initPlayKovo();
    handlers.pause();
    resyncGamePause(false);
    expect(isGamePaused()).toBe(true);
    resyncGamePause(true);
    expect(isGamePaused()).toBe(false);
  });

  it("avisa a partida e pede anúncio só da segunda em diante, respeitando o intervalo", () => {
    vi.useFakeTimers();
    const { sdk } = fakePlayKovo();
    initPlayKovo();
    playkovoGameplay(true);
    expect(sdk.gameplayStart).toHaveBeenCalledTimes(1);
    expect(sdk.showInterstitial).not.toHaveBeenCalled();
    playkovoGameplay(false);
    expect(sdk.gameplayStop).toHaveBeenCalledTimes(1);
    playkovoGameplay(true);
    expect(sdk.showInterstitial).toHaveBeenCalledTimes(1);
    expect(sdk.showInterstitial.mock.calls[0][0].placement).toBe("match_start");
    playkovoGameplay(false);
    playkovoGameplay(true);
    expect(sdk.showInterstitial).toHaveBeenCalledTimes(1);
    playkovoGameplay(false);
    vi.advanceTimersByTime(INTERSTITIAL_GAP_MS);
    playkovoGameplay(true);
    expect(sdk.showInterstitial).toHaveBeenCalledTimes(2);
  });

  it("o vídeo premiado só paga com onReward", async () => {
    const { sdk } = fakePlayKovo();
    const d = playkovoRewardedDriver();
    expect(await d.setup()).toBe(true);
    expect(await d.load()).toBe(true);
    expect(await d.show()).toEqual({ earned: true });
    expect(isGamePaused()).toBe(false);

    sdk.showRewarded.mockImplementationOnce((o: Opts) => {
      o.onClose?.();
      return Promise.resolve();
    });
    expect(await d.show()).toEqual({ earned: false, reason: "closed_early" });

    sdk.showRewarded.mockImplementationOnce((o: Opts) => {
      o.onError?.();
      return Promise.resolve();
    });
    expect(await d.show()).toEqual({ earned: false, reason: "no_ad" });
  });

  it("sem o SDK (bloqueador ou fora do PlayKovo) o jogo segue sem anúncio", async () => {
    initPlayKovo();
    playkovoGameplay(true);
    playkovoGameReady();
    const d = playkovoRewardedDriver();
    expect(await d.setup()).toBe(false);
    expect(await d.show()).toEqual({ earned: false, reason: "not_ready" });
  });
});

describe("PlayKovo: rostos com menos humores (limite de 500 arquivos)", () => {
  it("cai no humor mais parecido que o pacote leva", async () => {
    const { faceMood } = await import("../game/opponents");
    const kept = ["neutral", "happy"] as const;
    expect(faceMood("happy", kept)).toBe("happy");
    expect(faceMood("surprised", kept)).toBe("happy");
    expect(faceMood("sad", kept)).toBe("neutral");
    expect(faceMood("angry", kept)).toBe("neutral");
    expect(faceMood("thinking", kept)).toBe("neutral");
    expect(faceMood("sad", ["happy"])).toBe("happy");
  });

  it("sem lista, os outros pacotes seguem com os seis humores", async () => {
    const { faceMood, opponentFace } = await import("../game/opponents");
    expect(faceMood("angry", [])).toBe("angry");
    expect(opponentFace("alien", "thinking")).toMatch(/alien-thinking\.webp$/);
  });
});
