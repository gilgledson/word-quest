import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tracked: { name: string; params: Record<string, unknown> }[] = [];
const clarity: string[] = [];
vi.mock("../services/telemetry", () => ({
  track: (name: string, params: Record<string, unknown> = {}) =>
    tracked.push({ name, params }),
  setUserProperty: () => {},
}));
vi.mock("../services/clarity", () => ({
  clarityEvent: (name: string) => clarity.push(name),
  clarityTag: () => {},
  clarityUser: () => {},
}));

import {
  ABANDON_MS,
  enterMatch,
  finishMatch,
  flushAbandon,
  noteScreen,
  resetExitTracking,
  startExitTracking,
} from "../services/exitTracking";
import { levelsBucket, originOf, playDayBucket } from "../services/playerTags";

const info = { mode: "aventura", round: 3, score_player: 4, score_rival: 9 };
const names = () => tracked.map((t) => t.name);
const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (hidden ? "hidden" : "visible"),
  });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("Desistência e saída do app", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetExitTracking();
    tracked.length = 0;
    clarity.length = 0;
    startExitTracking();
  });
  afterEach(() => {
    setHidden(false);
    vi.useRealTimers();
  });

  it("app para segundo plano no meio da partida: app_hidden com a tela e o placar", () => {
    noteScreen("partida_aventura");
    vi.advanceTimersByTime(42_000);
    enterMatch("vs:vila-1:1", () => info);
    setHidden(true);
    const ev = tracked.find((t) => t.name === "app_hidden");
    expect(ev?.params).toMatchObject({
      screen: "partida_aventura",
      screen_s: 42,
      in_match: true,
      round: 3,
      score_rival: 9,
    });
    expect(clarity).toContain("saiu_do_app");
  });

  it("fora da partida, app_hidden só diz a tela", () => {
    noteScreen("home");
    setHidden(true);
    expect(tracked.find((t) => t.name === "app_hidden")?.params).toMatchObject({
      screen: "home",
      in_match: false,
    });
  });

  it("volta à mesma partida: não é desistência", () => {
    const leave = enterMatch("vs:vila-1:1", () => info);
    setHidden(true);
    vi.advanceTimersByTime(ABANDON_MS * 3);
    setHidden(false);
    expect(names()).not.toContain("match_abandon");
    leave(true);
  });

  it("saiu pelo voltar e não voltou em 5 minutos: match_abandon via voltar", () => {
    const leave = enterMatch("vs:vila-1:1", () => info);
    leave();
    expect(clarity).toContain("saiu_da_partida");
    vi.advanceTimersByTime(ABANDON_MS - 60_000);
    expect(names()).not.toContain("match_abandon");
    vi.advanceTimersByTime(120_000);
    const ev = tracked.find((t) => t.name === "match_abandon");
    expect(ev?.params).toMatchObject({ via: "voltar", round: 3 });
  });

  it("saiu e voltou à partida antes dos 5 minutos: cancela", () => {
    enterMatch("vs:vila-1:1", () => info)();
    vi.advanceTimersByTime(60_000);
    enterMatch("vs:vila-1:1", () => info);
    vi.advanceTimersByTime(ABANDON_MS * 2);
    expect(names()).not.toContain("match_abandon");
  });

  it("fechou o app na partida e só abriu outro dia: enviado na abertura, via app", () => {
    enterMatch("vs:vila-1:1", () => info);
    setHidden(true);
    // App morto: na próxima abertura não há partida na tela.
    flushAbandon(Date.now() + 26 * 3600_000);
    const ev = tracked.find((t) => t.name === "match_abandon");
    expect(ev?.params).toMatchObject({ via: "app", away_min: 1440 });
  });

  it("partida terminada ou já no resultado não vira desistência", () => {
    const leave = enterMatch("vs:vila-1:1", () => info);
    finishMatch("vs:vila-1:1");
    leave(true);
    const leave2 = enterMatch("vs:vila-1:2", () => null);
    leave2();
    vi.advanceTimersByTime(ABANDON_MS * 2);
    expect(names()).not.toContain("match_abandon");
  });
});

describe("Etiquetas do jogador", () => {
  it("origem pelo referrer da Play Store", () => {
    expect(
      originOf("utm_source=apps.facebook.com&utm_campaign=fb4a&utm_content=x"),
    ).toBe("meta");
    expect(originOf("gclid=abc123")).toBe("google_ads");
    expect(originOf("utm_source=google-play&utm_medium=organic")).toBe(
      "organico",
    );
    expect(originOf("utm_source=web&utm_medium=faixa")).toBe("site");
    expect(originOf("sala=ABC123")).toBe("convite");
    expect(originOf("")).toBe("desconhecida");
    expect(originOf("utm_source=xyz")).toBe("outra");
  });
  it("faixas de fases e de dia de jogo", () => {
    expect(levelsBucket({ stars: {} })).toBe("0");
    expect(levelsBucket({ stars: { a: 1, b: 2 } })).toBe("1-3");
    expect(playDayBucket({}, "2026-12-17")).toBe("novo");
    expect(playDayBucket({ firstDuelDay: "2026-12-17" }, "2026-12-17")).toBe(
      "0",
    );
    expect(playDayBucket({ firstDuelDay: "2026-12-16" }, "2026-12-17")).toBe(
      "1",
    );
    expect(playDayBucket({ firstDuelDay: "2026-12-01" }, "2026-12-17")).toBe(
      "7+",
    );
  });
});
