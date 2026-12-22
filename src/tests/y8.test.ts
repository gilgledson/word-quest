import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPortal, isSealedPortal, isY8 } from "../services/platform";
import { initY8, resetY8ForTests, y8MatchStart } from "../services/y8";
import { isGamePaused, resyncGamePause } from "../services/gamePause";
import { lang, setLang } from "../i18n";

vi.mock("../services/music", () => ({ holdMusic: vi.fn() }));

type AdOpts = {
  type: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  adBreakDone?: (i: { breakStatus: string }) => void;
};
function fakeY8(locale = "pt") {
  const sdk = {
    init: vi.fn(),
    showAd: vi.fn((_o: AdOpts) => Promise.resolve()),
    getPlatformLocale: vi.fn(() => Promise.resolve(locale)),
  };
  // Como o SDK de verdade: "ready" quando pedem de novo (o script já tinha carregado).
  (window as unknown as { y8: unknown }).y8 = {
    sdk: () => sdk,
    emitReadyEvent: () => window.dispatchEvent(new Event("y8sdk.ready")),
  };
  return sdk;
}
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  localStorage.clear();
  resetY8ForTests();
  vi.stubEnv("VITE_PLATFORM", "y8");
  vi.stubEnv("VITE_Y8_APP_ID", "app-1");
  vi.stubEnv("VITE_Y8_GAME_ID", "game-1");
});
afterEach(() => {
  vi.unstubAllEnvs();
  delete (window as unknown as { y8?: unknown }).y8;
  setLang("pt");
});

describe("Y8", () => {
  it("é portal fechado e só roda no build da Y8", () => {
    expect(isY8()).toBe(true);
    expect(isPortal()).toBe(true);
    expect(isSealedPortal()).toBe(true);
    vi.stubEnv("VITE_PLATFORM", "");
    expect(isY8()).toBe(false);
  });

  it("inicia o SDK mesmo se ele carregou antes (emitReadyEvent) e usa o idioma do site", async () => {
    const sdk = fakeY8("es");
    initY8();
    await flush();
    expect(sdk.init).toHaveBeenCalledWith(
      { appId: "app-1", autoLogin: false },
      { gameId: "game-1" },
    );
    expect(lang()).toBe("es");
  });

  it('"en" da Y8 é o "não sei": fica o idioma do navegador/jogador', async () => {
    setLang("pt");
    fakeY8("en");
    initY8();
    await flush();
    expect(lang()).toBe("pt");
  });

  it("sem App ID o SDK não liga (o jogo segue sem ele)", async () => {
    vi.stubEnv("VITE_Y8_APP_ID", "");
    const sdk = fakeY8();
    initY8();
    await flush();
    expect(sdk.init).not.toHaveBeenCalled();
  });

  it("perdeu o foco (clique fora / outra aba): pausa e volta ao voltar", () => {
    fakeY8();
    initY8();
    window.dispatchEvent(new Event("blur"));
    expect(isGamePaused()).toBe(true);
    window.dispatchEvent(new Event("focus"));
    expect(isGamePaused()).toBe(false);
    window.dispatchEvent(new Event("blur"));
    resyncGamePause(true); // toque na película
    expect(isGamePaused()).toBe(false);
  });

  it("anúncio da 2ª partida em diante; pausa só nos callbacks do anúncio", async () => {
    const sdk = fakeY8();
    initY8();
    await flush();
    y8MatchStart();
    expect(sdk.showAd).not.toHaveBeenCalled();
    y8MatchStart();
    expect(sdk.showAd).toHaveBeenCalledTimes(1);
    const opts = sdk.showAd.mock.calls[0][0];
    expect(opts.type).toBe("next");
    expect(isGamePaused()).toBe(false); // intervalo pulado não pausa nada
    opts.beforeAd!();
    expect(isGamePaused()).toBe(true);
    opts.afterAd!();
    expect(isGamePaused()).toBe(false);
  });
});
