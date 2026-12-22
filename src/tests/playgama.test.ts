import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPlaygama, isPortal } from "../services/platform";
import {
  initPlaygama,
  playgamaGameReady,
  playgamaMatchStart,
  resetPlaygamaForTests,
} from "../services/playgama";
import { playgamaStore } from "../services/playgamaStore";
import { initialPlayer } from "../services/repository";
import { isGamePaused, resyncGamePause } from "../services/gamePause";
import { setLang } from "../i18n";

type Handler = (v: never) => void;
function fakeBridge(opts: { audio?: boolean; lang?: string } = {}) {
  const handlers: Record<string, Handler> = {};
  const data: Record<string, unknown> = {};
  const b = {
    initialize: vi.fn(() => Promise.resolve()),
    setGameLoadingProgress: vi.fn(),
    EVENT_NAME: {
      AUDIO_STATE_CHANGED: "audio",
      PAUSE_STATE_CHANGED: "pause",
      INTERSTITIAL_STATE_CHANGED: "inter",
    },
    platform: {
      language: opts.lang ?? "es",
      isAudioEnabled: opts.audio ?? true,
      sendMessage: vi.fn(),
      on: (e: string, cb: Handler) => (handlers[e] = cb),
    },
    advertisement: {
      isInterstitialSupported: true,
      interstitialState: "closed",
      showInterstitial: vi.fn(),
      on: (e: string, cb: Handler) => (handlers[e] = cb),
    },
    storage: {
      get: vi.fn((k: string) => Promise.resolve(data[k] ?? null)),
      set: vi.fn((k: string, v: unknown) => {
        data[k] = v;
        return Promise.resolve();
      }),
    },
  };
  (globalThis as unknown as { bridge: unknown }).bridge = b;
  return { b, handlers };
}

beforeEach(() => {
  localStorage.clear();
  resetPlaygamaForTests();
  vi.stubEnv("VITE_PLATFORM", "playgama");
});
afterEach(() => {
  vi.unstubAllEnvs();
  delete (globalThis as unknown as { bridge?: unknown }).bridge;
});

describe("Playgama Bridge", () => {
  it("é um portal e só roda no build da Playgama", async () => {
    expect(isPlaygama()).toBe(true);
    expect(isPortal()).toBe(true);
    vi.stubEnv("VITE_PLATFORM", "");
    const { b } = fakeBridge();
    await initPlaygama();
    expect(b.initialize).not.toHaveBeenCalled();
  });

  it("inicializa, usa o idioma da plataforma na 1ª abertura e avisa game_ready uma vez", async () => {
    const { b } = fakeBridge({ lang: "es-419" });
    await initPlaygama();
    expect(b.initialize).toHaveBeenCalled();
    expect(localStorage.getItem("wordquest.lang")).toBe("es");
    playgamaGameReady();
    playgamaGameReady();
    expect(b.platform.sendMessage).toHaveBeenCalledTimes(1);
    expect(b.platform.sendMessage).toHaveBeenCalledWith("game_ready");
  });

  it("mantém a escolha do jogador enquanto a plataforma não troca de idioma", async () => {
    fakeBridge({ lang: "en" });
    await initPlaygama();
    setLang("pt"); // escolheu nas Configurações
    resetPlaygamaForTests();
    fakeBridge({ lang: "en" });
    await initPlaygama();
    expect(localStorage.getItem("wordquest.lang")).toBe("pt");
  });

  it("segue a plataforma quando ela troca de idioma (QA: pt_br depois de en)", async () => {
    fakeBridge({ lang: "en" });
    await initPlaygama();
    expect(localStorage.getItem("wordquest.lang")).toBe("en");
    resetPlaygamaForTests();
    fakeBridge({ lang: "pt_br" });
    await initPlaygama();
    expect(localStorage.getItem("wordquest.lang")).toBe("pt");
  });

  it("sem idioma da plataforma (ou um que o jogo não tem) fica em inglês", async () => {
    localStorage.setItem("wordquest.lang", "pt");
    fakeBridge({ lang: "de" });
    await initPlaygama();
    expect(localStorage.getItem("wordquest.lang")).toBe("en");
  });

  it("pausa da plataforma e anúncio congelam a partida até soltar", async () => {
    const { handlers } = fakeBridge();
    await initPlaygama();
    expect(isGamePaused()).toBe(false);
    (handlers.pause as (v: boolean) => void)(true);
    expect(isGamePaused()).toBe(true);
    (handlers.pause as (v: boolean) => void)(false);
    expect(isGamePaused()).toBe(false);
    (handlers.inter as (v: string) => void)("opened");
    expect(isGamePaused()).toBe(true);
    (handlers.inter as (v: string) => void)("closed");
    expect(isGamePaused()).toBe(false);
  });

  it("volta do anúncio sem o aviso de despausar: um toque na película solta o jogo", async () => {
    const { b, handlers } = fakeBridge();
    await initPlaygama();
    // O anúncio abre e o Bridge pausa; ele fecha, mas a volta da pausa nunca chega.
    (handlers.pause as (v: boolean) => void)(true);
    (handlers.inter as (v: string) => void)("opened");
    b.advertisement.interstitialState = "opened";
    resyncGamePause();
    expect(isGamePaused()).toBe(true); // foco voltou mas o Bridge diz anúncio aberto: segue pausado
    b.advertisement.interstitialState = "closed";
    resyncGamePause();
    expect(isGamePaused()).toBe(false);
  });

  it("toque na película solta mesmo com o Bridge ainda dizendo anúncio aberto", async () => {
    const { b, handlers } = fakeBridge();
    await initPlaygama();
    (handlers.pause as (v: boolean) => void)(true);
    (handlers.inter as (v: string) => void)("opened");
    b.advertisement.interstitialState = "opened";
    resyncGamePause(true);
    expect(isGamePaused()).toBe(false);
  });

  it("modo online desligado: nada de Firebase no build da Playgama", async () => {
    vi.resetModules();
    const { onlineConfigured } = await import("../services/firebaseConfig");
    const { firebaseApp } = await import("../services/firebaseApp");
    expect(onlineConfigured).toBe(false);
    expect(() => firebaseApp()).toThrow();
  });

  it("anúncio a partir da 2ª partida da sessão", async () => {
    const { b } = fakeBridge();
    await initPlaygama();
    playgamaMatchStart();
    expect(b.advertisement.showInterstitial).not.toHaveBeenCalled();
    playgamaMatchStart();
    expect(b.advertisement.showInterstitial).toHaveBeenCalledWith(
      "match_start",
    );
  });

  it("guarda e lê o progresso no armazenamento da plataforma", async () => {
    const { b } = fakeBridge();
    expect(await playgamaStore.load()).toBeUndefined(); // antes de inicializar
    await initPlaygama();
    const p = { ...initialPlayer, coins: 321 };
    await playgamaStore.save(p);
    expect(b.storage.set).toHaveBeenCalledWith("player", JSON.stringify(p));
    expect((await playgamaStore.load())?.coins).toBe(321);
  });
});
