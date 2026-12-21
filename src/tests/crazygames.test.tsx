import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { cssUrl, isCrazyGames, platform } from "../services/platform";
import { rewardedEnabled } from "../services/adsConfig";
import { accountFlag, pushGateEnabled } from "../services/featureFlags";
import { inviteText } from "../game/online";
import { STORE_URL, dailyShareText } from "../game/dailyShare";
import { temaIAAvailable } from "../services/temaIA";
import {
  crazyGameplay,
  crazyLoadingStart,
  crazyLoadingStop,
  resetCrazyGamesForTests,
} from "../services/crazyGames";
import { PrivacyNotice } from "../components/PrivacyNotice";
import { portalPaths } from "../content/content";

const portal = () => vi.stubEnv("VITE_PLATFORM", "crazygames");

beforeEach(() => {
  localStorage.clear();
  resetCrazyGamesForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  delete window.CrazyGames;
});

describe("destino do build (CrazyGames)", () => {
  it("web por padrão; crazygames só com VITE_PLATFORM", () => {
    expect(platform()).toBe("web");
    expect(isCrazyGames()).toBe(false);
    portal();
    expect(platform()).toBe("crazygames");
    expect(isCrazyGames()).toBe(true);
  });

  it("no portal: sem vídeo premiado, sem login Google e sem exigir avisos no duelo", () => {
    localStorage.setItem("wordquest.googleLink", "1");
    expect(accountFlag("googleLink")).toBe(true);
    portal();
    expect(rewardedEnabled()).toBe(false);
    expect(accountFlag("googleLink")).toBe(false);
    expect(accountFlag("googleSignIn")).toBe(false);
    expect(pushGateEnabled()).toBe(false);
    expect(temaIAAvailable()).toBe(false);
  });

  it("convite do duelo sem link para fora no portal", () => {
    expect(inviteText("ABC123")).toContain("https://wordquest.com.br/c/ABC123");
    portal();
    const text = inviteText("ABC123");
    expect(text).toContain("ABC123");
    expect(text).not.toMatch(/https?:\/\//);
  });

  it("texto do desafio diário sem o link da Play no portal", () => {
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
    expect(dailyShareText(args)).toContain(STORE_URL);
    portal();
    expect(dailyShareText(args)).not.toContain(STORE_URL);
  });
});

describe("SDK da CrazyGames", () => {
  function fakeSdk() {
    const game = {
      gameplayStart: vi.fn(),
      gameplayStop: vi.fn(),
      loadingStart: vi.fn(),
      loadingStop: vi.fn(),
    };
    window.CrazyGames = { SDK: { init: vi.fn(async () => {}), game } };
    return game;
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it("fora do portal nunca chama o SDK", async () => {
    const game = fakeSdk();
    crazyLoadingStart();
    crazyGameplay(true);
    await flush();
    expect(game.loadingStart).not.toHaveBeenCalled();
    expect(game.gameplayStart).not.toHaveBeenCalled();
  });

  it("no portal: carregando e partida, só quando muda", async () => {
    portal();
    const game = fakeSdk();
    crazyLoadingStart();
    crazyLoadingStart();
    crazyLoadingStop();
    crazyGameplay(false);
    crazyGameplay(true);
    crazyGameplay(true);
    crazyGameplay(false);
    await flush();
    expect(game.loadingStart).toHaveBeenCalledTimes(1);
    expect(game.loadingStop).toHaveBeenCalledTimes(1);
    expect(game.gameplayStart).toHaveBeenCalledTimes(1);
    expect(game.gameplayStop).toHaveBeenCalledTimes(1);
  });

  it("SDK que falha não quebra o jogo", async () => {
    portal();
    window.CrazyGames = {
      SDK: {
        init: vi.fn(async () => {
          throw new Error("bloqueado");
        }),
        game: {} as never,
      },
    };
    expect(() => crazyGameplay(true)).not.toThrow();
    await flush();
  });
});

describe("aviso de privacidade do portal", () => {
  it("não aparece fora do portal", () => {
    render(<PrivacyNotice visible />);
    expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
  });

  it("aparece no portal, com link para a política, e some no OK para sempre", () => {
    portal();
    const { unmount } = render(<PrivacyNotice visible />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe(
      "https://wordquest.com.br/privacidade/",
    );
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
    unmount();
    render(<PrivacyNotice visible />);
    expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
  });
});

describe("caminhos das imagens no portal", () => {
  const content = {
    themes: [{ art: "/art/temas/animais.webp", nome: "Animais (art/)" }],
    music: "/audio/x.mp3",
    remote: "https://x.web.app/art/y.webp",
  };
  it("fora do portal o conteúdo fica igual", () => {
    expect(portalPaths(content)).toBe(content);
  });
  it("no portal, /art/ e /audio/ viram relativos; links completos e textos ficam", () => {
    portal();
    const out = portalPaths(content);
    expect(out.themes[0].art).toBe("./art/temas/animais.webp");
    expect(out.themes[0].nome).toBe("Animais (art/)");
    expect(out.music).toBe("./audio/x.mp3");
    expect(out.remote).toBe("https://x.web.app/art/y.webp");
    expect(portalPaths(out)).toEqual(out);
  });
});

describe("imagem em variável de CSS", () => {
  it("fora do portal fica como veio; no portal vira endereço completo", () => {
    expect(cssUrl("/art/t.webp")).toBe("url(/art/t.webp)");
    portal();
    expect(cssUrl("./art/t.webp")).toBe(
      `url(${new URL("./art/t.webp", document.baseURI).href})`,
    );
  });
});
