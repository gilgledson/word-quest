import { describe, expect, it } from "vitest";
import {
  REWARDED,
  VIDEO_HINTS,
  creditVideoHints,
  spendVideoHint,
} from "../game/rewarded";
import { quoteHint } from "../game/premium";
import { mergeCloud, parseCloud, cloudText } from "../game/cloudSave";
import { initialPlayer, type Player } from "../services/repository";

const D = "2026-12-17";
const base = (over: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  ...over,
});
const quote = (videoHints: number, extra = {}) =>
  quoteHint({
    baseCost: 40,
    hintsUsedInMatch: 1,
    plus: false,
    easyDuel: false,
    online: false,
    starterLeft: 0,
    videoHints,
    ...extra,
  });

describe("dicas do vídeo (aviso de moedas da Dica)", () => {
  it("o vídeo dá 5 dicas, não moedas, e conta no limite diário", () => {
    const p = creditVideoHints(base({ coins: 5 }), D);
    expect(VIDEO_HINTS).toBe(5);
    expect(p.videoHints).toBe(5);
    expect(p.coins).toBe(5);
    expect(p.rewarded).toEqual({ date: D, count: 1 });
    expect(creditVideoHints(p, D).videoHints).toBe(10);
  });
  it("sem vídeos restantes hoje, nada muda", () => {
    const p = base({ rewarded: { date: D, count: REWARDED.maxPerDay } });
    expect(creditVideoHints(p, D)).toBe(p);
  });
  it("gastar nunca fica abaixo de zero", () => {
    expect(spendVideoHint(base({ videoHints: 1 })).videoHints).toBe(0);
    expect(spendVideoHint(base()).videoHints).toBe(0);
  });
  it("com dicas do vídeo a dica sai grátis e gasta uma; sem elas, cobra o preço", () => {
    expect(quote(2)).toEqual({
      cost: 0,
      freeReason: "video",
      consumeStarterHint: false,
      consumeVideoHint: true,
    });
    expect(quote(0)?.cost).toBe(40);
  });
  it("Plus e boas-vindas vêm antes (não gastam as do vídeo); limite de dicas continua", () => {
    expect(quote(3, { hintsUsedInMatch: 0, plus: true })?.freeReason).toBe(
      "plus",
    );
    expect(
      quote(3, { hintsUsedInMatch: 0, easyDuel: true, starterLeft: 2 })
        ?.freeReason,
    ).toBe("starter");
    expect(quote(3, { baseCost: undefined })).toBeUndefined();
  });
  it("nuvem: guarda o saldo e junta pelo maior", () => {
    const saved = parseCloud(cloudText(base({ videoHints: 3 })));
    expect(saved?.videoHints).toBe(3);
    expect(mergeCloud(base({ videoHints: 1 }), saved!).videoHints).toBe(3);
    expect(
      mergeCloud(base(), parseCloud(cloudText(base()))!).videoHints,
    ).toBeUndefined();
  });
});
