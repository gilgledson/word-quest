import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { today } from "../data/catalog";
import {
  AD_BREAK,
  adBreakDue,
  countDuel,
  markShown,
  type AdBreakState,
} from "../game/adBreak";
import { ADS_CONFIG, interstitialUnit } from "../services/adsConfig";
import {
  BREAK_RETRY_MS,
  BREAK_WAIT_MS,
  noteDuelEnd,
  playAdBreakIfDue,
  setBreakDriver,
  type BreakDriver,
} from "../services/interstitialAds";
import { setAdDriver } from "../services/rewardedAds";
import * as telemetry from "../services/telemetry";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

// O vídeo de tela cheia está desligado no app desde 16/12/2026; aqui a regra é testada ligada.
const CONFIG = ADS_CONFIG as { interstitialEnabled: boolean };
const SHIPPED = CONFIG.interstitialEnabled;
beforeEach(() => {
  CONFIG.interstitialEnabled = true;
});
afterEach(() => {
  CONFIG.interstitialEnabled = SHIPPED;
});

const DAY = "2026-12-02";
const video = (o: Partial<AdBreakState> = {}): AdBreakState => ({
  date: DAY,
  duels: 0,
  shown: 0,
  ...o,
});

describe("regra do vídeo a cada 3 partidas", () => {
  it("conta as partidas do dia e zera no dia seguinte", () => {
    let s = countDuel(undefined, DAY);
    s = countDuel(s, DAY);
    expect(s).toEqual(video({ duels: 2, since: 2 }));
    const next = countDuel(markShown(s, DAY, 1000), "2026-12-03");
    expect(next).toMatchObject({ date: "2026-12-03", duels: 1, shown: 0 });
  });

  it("é hora a cada 3 partidas, sem limite prático por dia (teto 30), com 3 min entre os vídeos", () => {
    const NOW = 10_000_000;
    expect(AD_BREAK).toMatchObject({ afterDuels: 3, maxPerDay: 30 });
    expect(adBreakDue(video({ duels: 2, since: 2 }), DAY, NOW)).toBe(false);
    expect(adBreakDue(video({ duels: 3, since: 3 }), DAY, NOW)).toBe(true);
    // Depois de um vídeo: mais 3 partidas e 3 minutos.
    let s = markShown(video({ duels: 3, since: 3 }), DAY, NOW);
    for (let i = 0; i < 2; i++) s = countDuel(s, DAY);
    expect(adBreakDue(s, DAY, NOW + AD_BREAK.minGapMs)).toBe(false);
    s = countDuel(s, DAY);
    expect(adBreakDue(s, DAY, NOW + 60_000)).toBe(false);
    expect(adBreakDue(s, DAY, NOW + AD_BREAK.minGapMs)).toBe(true);
    // Quem joga muito continua vendo; só o teto de segurança para.
    expect(adBreakDue(video({ duels: 20, since: 3, shown: 4 }), DAY, NOW)).toBe(
      true,
    );
    expect(
      adBreakDue(video({ duels: 99, since: 3, shown: 30 }), DAY, NOW),
    ).toBe(false);
    expect(adBreakDue(video({ duels: 4, since: 4 }), "2026-12-03")).toBe(false);
    expect(adBreakDue(undefined, DAY)).toBe(false);
  });

  it("quem era do grupo controle do teste antigo também vê", () => {
    expect(
      adBreakDue({ ...video({ duels: 3 }), group: "controle" }, DAY, 0),
    ).toBe(true);
  });

  it("usa o bloco de teste do Google fora do build da loja", () => {
    expect(interstitialUnit()).toEqual({
      adId: "ca-app-pub-3940256099942544/1033173712",
      isTesting: true,
    });
  });
});

describe("vídeo ao sair do resultado", () => {
  let shows = 0;
  let outcome: { shown: boolean; reason?: string } = { shown: true };
  const fake: BreakDriver = {
    load: async () => true,
    show: async () => {
      shows++;
      return outcome;
    },
  };
  beforeEach(() => {
    shows = 0;
    outcome = { shown: true };
    // O SDK do vídeo premiado é iniciado antes: aqui, um falso que nunca carrega.
    setAdDriver({
      setup: async () => true,
      load: async () => false,
      show: async () => ({ earned: false, reason: "x" }),
    });
    setBreakDriver(fake);
    usePlayer.setState({ player: { ...initialPlayer, tutorialDone: true } });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setBreakDriver(undefined);
    setAdDriver(undefined);
  });

  it("toca depois da 3ª partida e de novo 3 partidas e 3 min depois", async () => {
    const t0 = Date.now();
    const now = vi.spyOn(Date, "now").mockReturnValue(t0);
    for (let i = 0; i < 2; i++) {
      noteDuelEnd();
      await playAdBreakIfDue();
    }
    expect(shows).toBe(0);
    noteDuelEnd();
    await playAdBreakIfDue();
    expect(shows).toBe(1);
    expect(usePlayer.getState().player.adBreak).toMatchObject({
      date: today(),
      duels: 3,
      shown: 1,
      since: 0,
    });
    for (let i = 0; i < 3; i++) noteDuelEnd();
    await playAdBreakIfDue();
    expect(shows).toBe(1); // cedo demais
    now.mockReturnValue(t0 + AD_BREAK.minGapMs);
    await playAdBreakIfDue();
    expect(shows).toBe(2);
  });

  it("para no teto de segurança do dia", async () => {
    let t = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => t);
    for (let i = 0; i < AD_BREAK.maxPerDay * AD_BREAK.afterDuels + 6; i++) {
      noteDuelEnd();
      await playAdBreakIfDue();
      t += AD_BREAK.minGapMs;
    }
    expect(shows).toBe(AD_BREAK.maxPerDay);
  });

  it("se o vídeo falhar, tenta de novo na próxima saída", async () => {
    for (let i = 0; i < 3; i++) noteDuelEnd();
    outcome = { shown: false, reason: "show_failed" };
    await playAdBreakIfDue();
    expect(usePlayer.getState().player.adBreak?.shown).toBe(0);
    outcome = { shown: true };
    await playAdBreakIfDue();
    expect(shows).toBe(2);
    expect(usePlayer.getState().player.adBreak?.shown).toBe(1);
  });

  it("desligado na configuração, nada toca", async () => {
    const before = ADS_CONFIG.interstitialEnabled;
    (ADS_CONFIG as { interstitialEnabled: boolean }).interstitialEnabled =
      false;
    try {
      for (let i = 0; i < 3; i++) noteDuelEnd();
      await playAdBreakIfDue();
      expect(shows).toBe(0);
    } finally {
      (ADS_CONFIG as { interstitialEnabled: boolean }).interstitialEnabled =
        before;
    }
  });
});

describe("vídeo de tela cheia pronto a tempo", () => {
  let shows = 0;
  let loads = 0;
  beforeEach(() => {
    shows = 0;
    loads = 0;
    setAdDriver({
      setup: async () => true,
      load: async () => false,
      show: async () => ({ earned: false, reason: "x" }),
    });
    usePlayer.setState({ player: { ...initialPlayer, tutorialDone: true } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    setBreakDriver(undefined);
    setAdDriver(undefined);
  });
  const show = async () => {
    shows++;
    return { shown: true };
  };

  it("carga que falha tenta de novo sozinha e o vídeo fica pronto para a saída", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const track = vi.spyOn(telemetry, "track");
    let fail = true;
    setBreakDriver({
      load: async () => {
        loads++;
        if (fail)
          throw { code: 0, message: "Unable to obtain a JavascriptEngine." };
        return true;
      },
      show,
    });
    noteDuelEnd();
    noteDuelEnd(); // falta uma partida: começa a carregar (e falha)
    await vi.advanceTimersByTimeAsync(0);
    expect(loads).toBe(1);
    expect(track).toHaveBeenCalledWith(
      "ad_break_unavailable",
      expect.objectContaining({
        step: "load",
        code: "0",
        reason: "Unable to obtain a JavascriptEngine.",
        attempt: 0,
      }),
    );
    fail = false;
    await vi.advanceTimersByTimeAsync(BREAK_RETRY_MS[0]);
    expect(loads).toBe(2);
    noteDuelEnd();
    await playAdBreakIfDue();
    expect(shows).toBe(1);
    expect(loads).toBe(3); // o próximo vídeo já começou a carregar
  });

  it("desiste depois de 3 novas tentativas", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    setBreakDriver({
      load: async () => {
        loads++;
        return false;
      },
      show,
    });
    noteDuelEnd();
    noteDuelEnd();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(loads).toBe(1 + BREAK_RETRY_MS.length);
  });

  it("vídeo que demora não abre dentro da próxima partida; fica para a próxima saída", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let finish: (ok: boolean) => void = () => {};
    setBreakDriver({
      load: () =>
        new Promise<boolean>((r) => {
          loads++;
          finish = r;
        }),
      show,
    });
    for (let i = 0; i < 3; i++) noteDuelEnd();
    const exit = playAdBreakIfDue();
    await vi.advanceTimersByTimeAsync(BREAK_WAIT_MS);
    await exit;
    finish(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(shows).toBe(0);
    expect(usePlayer.getState().player.adBreak?.shown).toBe(0);
    // Na saída seguinte o vídeo já está pronto.
    noteDuelEnd();
    await playAdBreakIfDue();
    expect(shows).toBe(1);
    expect(loads).toBe(2);
  });

  it("sem carregar o próximo depois do último vídeo do dia", async () => {
    let t = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => t);
    setBreakDriver({
      load: async () => {
        loads++;
        return true;
      },
      show,
    });
    for (let i = 0; i < AD_BREAK.maxPerDay * AD_BREAK.afterDuels + 3; i++) {
      noteDuelEnd();
      await playAdBreakIfDue();
      t += AD_BREAK.minGapMs;
    }
    expect(shows).toBe(AD_BREAK.maxPerDay);
    expect(loads).toBe(AD_BREAK.maxPerDay);
  });
});
