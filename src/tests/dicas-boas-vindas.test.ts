import { describe, expect, it } from "vitest";
import { quoteHint } from "../game/premium";
import {
  normalizeStarterHints,
  spendStarterHint,
  STARTER_HINTS,
  starterHintsLeft,
} from "../game/starterHints";
import { mergeCloud, parseCloud, toCloud } from "../game/cloudSave";
import { initialPlayer, type Player } from "../services/repository";

const base = {
  baseCost: 20,
  hintsUsedInMatch: 0,
  plus: false,
  easyDuel: true,
  online: false,
  starterLeft: 5,
};

describe("cotação da Dica (quoteHint)", () => {
  it("1ª dica do duelo fácil sai grátis pelo saldo de boas-vindas", () => {
    expect(quoteHint(base)).toEqual({
      cost: 0,
      freeReason: "starter",
      consumeStarterHint: true,
    });
  });
  it("só a 1ª dica da partida é grátis", () => {
    expect(quoteHint({ ...base, hintsUsedInMatch: 1, baseCost: 40 })).toEqual({
      cost: 40,
      freeReason: null,
      consumeStarterHint: false,
    });
  });
  it("sem saldo, preço normal", () => {
    expect(quoteHint({ ...base, starterLeft: 0 })?.cost).toBe(20);
  });
  it("Plus é grátis sem gastar o saldo de boas-vindas", () => {
    expect(quoteHint({ ...base, plus: true })).toEqual({
      cost: 0,
      freeReason: "plus",
      consumeStarterHint: false,
    });
    expect(
      quoteHint({ ...base, plus: true, starterLeft: 0, easyDuel: false })?.cost,
    ).toBe(0);
  });
  it("online e nível médio pagam", () => {
    expect(quoteHint({ ...base, online: true })?.cost).toBe(20);
    expect(quoteHint({ ...base, easyDuel: false })?.cost).toBe(20);
  });
  it("sem dicas na partida, não há cotação", () => {
    expect(quoteHint({ ...base, baseCost: undefined })).toBeUndefined();
  });
});

describe("dicas de boas-vindas no jogador", () => {
  const fresh: Player = { ...initialPlayer };
  const veteran: Player = { ...initialPlayer, stars: { "vila-1": 2 } };
  it("migração: novo ganha 5, quem já tem fase vencida ou o 1º duelo, 0", () => {
    expect(starterHintsLeft(normalizeStarterHints(fresh))).toBe(5);
    expect(starterHintsLeft(normalizeStarterHints(veteran))).toBe(0);
    expect(
      starterHintsLeft(
        normalizeStarterHints({ ...fresh, milestones: ["first_duel_end"] }),
      ),
    ).toBe(0);
    // Abriu, mas não terminou o 1º duelo: ainda é novo.
    expect(
      starterHintsLeft(
        normalizeStarterHints({ ...fresh, milestones: ["first_move"] }),
      ),
    ).toBe(5);
  });
  it("sem o campo, nenhuma dica (nunca `?? 5`): a migração decide antes", () => {
    expect(starterHintsLeft(fresh)).toBe(0);
  });
  it("a normalização roda uma vez: depois de gravado, não é recalculada", () => {
    const once = normalizeStarterHints(fresh);
    expect(normalizeStarterHints(once)).toBe(once);
    // Venceu fases depois: continua com o saldo que tinha.
    const later = normalizeStarterHints({ ...once, stars: { "vila-1": 3 } });
    expect(starterHintsLeft(later)).toBe(5);
  });
  it("gastar desce de 5 até 0 e não passa disso", () => {
    let p = normalizeStarterHints(fresh);
    for (let i = 0; i < 7; i++) p = spendStarterHint(p);
    expect(p.starterHintsUsed).toBe(STARTER_HINTS);
    expect(starterHintsLeft(p)).toBe(0);
  });
});

describe("dicas de boas-vindas no cloud save", () => {
  const local = normalizeStarterHints({ ...initialPlayer });
  it("vai para a conta e volta", () => {
    const p = spendStarterHint(local);
    const back = parseCloud(JSON.stringify(toCloud(p)))!;
    expect(back.starterHintsUsed).toBe(1);
  });
  it("entre aparelhos vale o maior número de usadas (restaurar um save antigo não devolve)", () => {
    const usedTwo = spendStarterHint(spendStarterHint(local));
    const oldCloud = toCloud(local); // 0 usadas
    expect(mergeCloud(usedTwo, oldCloud).starterHintsUsed).toBe(2);
    const newCloud = toCloud({ ...local, starterHintsUsed: 4 });
    expect(mergeCloud(usedTwo, newCloud).starterHintsUsed).toBe(4);
  });
  it("save antigo da conta, de antes do campo, com fases vencidas: o aparelho novo não ganha dicas", () => {
    const oldSave = toCloud({ ...initialPlayer, stars: { "vila-1": 2 } });
    delete oldSave.starterHintsUsed;
    const merged = mergeCloud(local, oldSave);
    expect(starterHintsLeft(merged)).toBe(0);
  });
  it("save antigo sem o campo e sem progresso: o jogador novo mantém as 5", () => {
    const oldSave = toCloud({ ...initialPlayer });
    delete oldSave.starterHintsUsed;
    expect(starterHintsLeft(mergeCloud(local, oldSave))).toBe(5);
  });
});
