import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMinijuegos, isPortal, isSealedPortal } from "../services/platform";
import {
  initMinijuegos,
  minijuegosMatchStart,
  resetMinijuegosForTests,
} from "../services/minijuegos";
import { isGamePaused, resyncGamePause } from "../services/gamePause";
import { lang, setLang } from "../i18n";

vi.mock("../services/music", () => ({ holdMusic: vi.fn() }));

type Cb = () => void;
function fakeLeChuck({ ready = true } = {}) {
  const api = {
    events: { onApiReady: vi.fn((cb: Cb) => ready && cb()) },
    ads: {
      showInterlevelAd: vi.fn(
        (_tag: string, _play: Cb, _ok: Cb, _ko: Cb) => {},
      ),
    },
  };
  const ctor = vi.fn(function () {
    return api;
  });
  (window as unknown as { LeChuckAPI: unknown }).LeChuckAPI = ctor;
  return { api, ctor };
}
function visit(search: string) {
  window.history.replaceState(null, "", `/${search}`);
}

beforeEach(() => {
  localStorage.clear();
  resetMinijuegosForTests();
  vi.stubEnv("VITE_PLATFORM", "minijuegos");
  vi.stubEnv("VITE_MINIJUEGOS_AD_TAG", "https://ads.example/tag.xml");
  setLang("pt");
});
afterEach(() => {
  vi.unstubAllEnvs();
  const w = window as unknown as { LeChuckAPI?: unknown; lechuck?: unknown };
  delete w.LeChuckAPI;
  delete w.lechuck;
  resyncGamePause(true);
  visit("");
  setLang("pt");
});

describe("Minijuegos", () => {
  it("é portal aberto (com servidor) e só roda no build do Minijuegos", () => {
    expect(isMinijuegos()).toBe(true);
    expect(isPortal()).toBe(true);
    expect(isSealedPortal()).toBe(false);
    vi.stubEnv("VITE_PLATFORM", "");
    expect(isMinijuegos()).toBe(false);
  });

  it("usa o idioma do site (mp_locale) e cria uma instância só da API", () => {
    visit("?mp_locale=es_ES&mp_game_id=1");
    const { ctor } = fakeLeChuck();
    initMinijuegos();
    expect(lang()).toBe("es");
    expect(ctor).toHaveBeenCalledTimes(1);
  });

  it("sem mp_locale fica o idioma do navegador/jogador", () => {
    fakeLeChuck();
    initMinijuegos();
    expect(lang()).toBe("pt");
  });

  it("a escolha do jogador vale enquanto o site não trocar de idioma", () => {
    visit("?mp_locale=es_ES");
    fakeLeChuck();
    initMinijuegos();
    setLang("en"); // o jogador trocou dentro do jogo
    initMinijuegos();
    expect(lang()).toBe("en");
  });

  it("jogo hospedado por eles: aproveita a instância que já existe", () => {
    const { api, ctor } = fakeLeChuck();
    (window as unknown as { lechuck: unknown }).lechuck = api;
    initMinijuegos();
    expect(ctor).not.toHaveBeenCalled();
    expect(api.events.onApiReady).toHaveBeenCalled();
  });

  it("anúncio da 2ª partida em diante; pausa do começo ao fim do anúncio", () => {
    const { api } = fakeLeChuck();
    initMinijuegos();
    minijuegosMatchStart();
    expect(api.ads.showInterlevelAd).not.toHaveBeenCalled();
    minijuegosMatchStart();
    expect(api.ads.showInterlevelAd).toHaveBeenCalledTimes(1);
    const [tag, onPlay, onOk, onKo] = api.ads.showInterlevelAd.mock.calls[0];
    expect(tag).toBe("https://ads.example/tag.xml");
    expect(isGamePaused()).toBe(false); // sem anúncio na tela nada pausa
    onPlay();
    expect(isGamePaused()).toBe(true);
    onOk();
    expect(isGamePaused()).toBe(false);
    onPlay();
    onKo();
    expect(isGamePaused()).toBe(false);
    onPlay();
    resyncGamePause(true); // toque na película
    expect(isGamePaused()).toBe(false);
  });

  it("sem adTagURL não pede anúncio (o de demonstração é proibido no ar)", () => {
    vi.stubEnv("VITE_MINIJUEGOS_AD_TAG", "");
    const { api } = fakeLeChuck();
    initMinijuegos();
    minijuegosMatchStart();
    minijuegosMatchStart();
    expect(api.ads.showInterlevelAd).not.toHaveBeenCalled();
  });

  it("API ainda não pronta ou ausente: o jogo segue sem anúncio", () => {
    const { api } = fakeLeChuck({ ready: false });
    initMinijuegos();
    minijuegosMatchStart();
    minijuegosMatchStart();
    expect(api.ads.showInterlevelAd).not.toHaveBeenCalled();
    resetMinijuegosForTests();
    delete (window as unknown as { LeChuckAPI?: unknown }).LeChuckAPI;
    expect(() => {
      initMinijuegos();
      minijuegosMatchStart();
    }).not.toThrow();
  });
});
