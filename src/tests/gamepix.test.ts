import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isGamePix, isPortal, isSealedPortal } from "../services/platform";
import {
  gamepixGameReady,
  gamepixMatchStart,
  initGamePix,
  resetGamePixForTests,
} from "../services/gamepix";
import { GAMEPIX_SAVE_KEY, gamepixStore } from "../services/gamepixStore";
import { initialPlayer } from "../services/repository";
import { isGamePaused } from "../services/gamePause";
import { lang, setLang } from "../i18n";
import { holdMusic } from "../services/music";

vi.mock("../services/music", () => ({ holdMusic: vi.fn() }));

function fakeSdk(opts: { lang?: string } = {}) {
  const handlers: Record<string, () => void> = {};
  const g = {
    lang: vi.fn(() => opts.lang ?? "pt"),
    lifecycle: {
      loading: vi.fn(),
      loaded: vi.fn(() => Promise.resolve({})),
      gameStart: vi.fn(),
    },
    events: { on: (e: string, cb: () => void) => (handlers[e] = cb) },
    ads: { interstitial: vi.fn(() => Promise.resolve({ success: true })) },
  };
  (globalThis as unknown as { GamePix: unknown }).GamePix = g;
  return { g, handlers };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  localStorage.clear();
  resetGamePixForTests();
  vi.stubEnv("VITE_PLATFORM", "gamepix");
});
afterEach(() => {
  vi.unstubAllEnvs();
  delete (globalThis as unknown as { GamePix?: unknown }).GamePix;
  setLang("pt");
});

describe("GamePix", () => {
  it("é um portal fechado (sem servidor, GA4 nem link para fora)", () => {
    expect(isGamePix()).toBe(true);
    expect(isPortal()).toBe(true);
    expect(isSealedPortal()).toBe(true);
  });

  it("pausa do portal congela e solta o jogo", () => {
    const { handlers } = fakeSdk();
    initGamePix();
    handlers.pause();
    expect(isGamePaused()).toBe(true);
    handlers.pause();
    handlers.resume();
    expect(isGamePaused()).toBe(false);
  });

  it("declara soundOff/soundOn: mudo sem pausar, e o som só volta quando pausa e mudo soltam", () => {
    const { g, handlers } = fakeSdk();
    initGamePix();
    const sdk = g as unknown as { soundOff: () => void; soundOn: () => void };
    expect(typeof sdk.soundOff).toBe("function");
    expect(typeof sdk.soundOn).toBe("function");
    vi.mocked(holdMusic).mockClear();
    sdk.soundOff();
    expect(isGamePaused()).toBe(false);
    expect(vi.mocked(holdMusic).mock.calls).toEqual([[true]]);
    handlers.pause();
    sdk.soundOn();
    expect(vi.mocked(holdMusic).mock.calls).toEqual([[true]]);
    handlers.resume();
    expect(vi.mocked(holdMusic).mock.calls).toEqual([[true], [false]]);
  });

  it("usa o idioma do portal e cai para inglês quando o jogo não tem", () => {
    fakeSdk({ lang: "es" });
    initGamePix();
    expect(lang()).toBe("es");
    resetGamePixForTests();
    localStorage.clear();
    fakeSdk({ lang: "it" });
    initGamePix();
    expect(lang()).toBe("en");
  });

  it("avisa carregado uma vez e o início do jogo na primeira partida, sem anúncio", async () => {
    const { g } = fakeSdk();
    initGamePix();
    gamepixGameReady();
    gamepixGameReady();
    expect(g.lifecycle.loaded).toHaveBeenCalledTimes(1);
    expect(g.lifecycle.loading).toHaveBeenLastCalledWith(100);
    gamepixMatchStart();
    await flush();
    expect(g.lifecycle.gameStart).toHaveBeenCalled();
    expect(g.ads.interstitial).not.toHaveBeenCalled();
  });

  it("pede anúncio da segunda partida em diante, um por vez e só depois de carregado", async () => {
    const { g } = fakeSdk();
    initGamePix();
    gamepixMatchStart();
    gamepixMatchStart();
    await flush();
    expect(g.ads.interstitial).not.toHaveBeenCalled();
    gamepixGameReady();
    gamepixMatchStart();
    gamepixMatchStart();
    await flush();
    expect(g.ads.interstitial).toHaveBeenCalledTimes(1);
    gamepixMatchStart();
    await flush();
    expect(g.ads.interstitial).toHaveBeenCalledTimes(2);
  });

  it("sem o SDK (bloqueado) nada quebra", () => {
    expect(() => {
      initGamePix();
      gamepixGameReady();
      gamepixMatchStart();
    }).not.toThrow();
  });

  it("guarda o progresso no localStorage numa chave fixa", async () => {
    const p = { ...initialPlayer, coins: 321 };
    await gamepixStore.save(p);
    expect(localStorage.getItem(GAMEPIX_SAVE_KEY)).toContain('"coins":321');
    expect((await gamepixStore.load())?.coins).toBe(321);
    localStorage.setItem(GAMEPIX_SAVE_KEY, "{quebrado");
    expect(await gamepixStore.load()).toBeUndefined();
  });
});
