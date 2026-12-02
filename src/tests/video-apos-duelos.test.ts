import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { today } from "../data/catalog";
import {
  AD_BREAK,
  adBreakDue,
  countDuel,
  drawGroup,
  markShown,
  type AdBreakState,
} from "../game/adBreak";
import { ADS_CONFIG, interstitialUnit } from "../services/adsConfig";
import {
  noteDuelEnd,
  playAdBreakIfDue,
  setBreakDriver,
  type BreakDriver,
} from "../services/interstitialAds";
import { setAdDriver } from "../services/rewardedAds";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

const DAY = "2026-12-02";
const video = (o: Partial<AdBreakState> = {}): AdBreakState => ({
  group: "video",
  date: DAY,
  duels: 0,
  shown: 0,
  ...o,
});

describe("regra do vídeo após o 3º duelo", () => {
  it("sorteia metade para cada grupo", () => {
    expect(drawGroup(() => 0.2)).toBe("video");
    expect(drawGroup(() => 0.7)).toBe("controle");
  });

  it("conta os duelos do dia e zera no dia seguinte, mantendo o grupo", () => {
    let s = countDuel(undefined, DAY, () => 0.1);
    s = countDuel(s, DAY);
    expect(s).toEqual(video({ duels: 2 }));
    expect(countDuel(markShown(s, DAY), "2026-12-03")).toEqual(
      video({ date: "2026-12-03", duels: 1 }),
    );
  });

  it("é hora só no grupo video, a partir do 3º duelo e uma vez por dia", () => {
    expect(AD_BREAK.afterDuels).toBe(3);
    expect(adBreakDue(video({ duels: 2 }), DAY)).toBe(false);
    expect(adBreakDue(video({ duels: 3 }), DAY)).toBe(true);
    expect(adBreakDue(video({ duels: 5 }), DAY)).toBe(true);
    expect(adBreakDue(video({ duels: 4, shown: 1 }), DAY)).toBe(false);
    expect(adBreakDue({ ...video({ duels: 4 }), group: "controle" }, DAY)).toBe(
      false,
    );
    expect(adBreakDue(video({ duels: 4 }), "2026-12-03")).toBe(false);
    expect(adBreakDue(undefined, DAY)).toBe(false);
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
    vi.spyOn(Math, "random").mockReturnValue(0.1); // grupo "video"
    usePlayer.setState({ player: { ...initialPlayer, tutorialDone: true } });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setBreakDriver(undefined);
    setAdDriver(undefined);
  });

  it("toca uma vez depois do 3º duelo do dia, e não no 4º", async () => {
    noteDuelEnd();
    noteDuelEnd();
    await playAdBreakIfDue();
    expect(shows).toBe(0);
    noteDuelEnd();
    await playAdBreakIfDue();
    expect(shows).toBe(1);
    expect(usePlayer.getState().player.adBreak).toMatchObject({
      group: "video",
      date: today(),
      duels: 3,
      shown: 1,
    });
    noteDuelEnd();
    await playAdBreakIfDue();
    expect(shows).toBe(1);
  });

  it("o grupo controle nunca vê o vídeo", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    for (let i = 0; i < 5; i++) {
      noteDuelEnd();
      await playAdBreakIfDue();
    }
    expect(shows).toBe(0);
    expect(usePlayer.getState().player.adBreak?.group).toBe("controle");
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
