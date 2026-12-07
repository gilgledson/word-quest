import { describe, expect, it } from "vitest";
import { levels } from "../data/catalog";
import {
  duelCoins,
  economy,
  positions,
  PuzzleEngine,
  type Session,
} from "../game/crossword-engine";
import { LOGIN_REWARDS } from "../game/loginReward";
import { doubleableCoins, REWARDED } from "../game/rewarded";
import { settleSession } from "../features/puzzle/settleSession";
import { initialPlayer, type Player } from "../services/repository";

/** Tabela de ganhos de 7/12/2026: menos moedas por partida, vídeo vale mais que uma vitória. */
describe("tabela de ganhos", () => {
  it("duelo: vitória 30, empate 15, derrota não tira", () => {
    expect(economy.duel).toEqual({ win: 30, draw: 15, loss: 0 });
    expect(duelCoins("loss")).toBe(0);
    expect(duelCoins("loss", true)).toBe(0);
  });
  it("depois de 10 vitórias pagas no dia, cada vitória paga 10", () => {
    expect(duelCoins("win", false, 9)).toBe(30);
    expect(duelCoins("win", false, 10)).toBe(10);
    expect(duelCoins("win", true, 25)).toBe(10);
    expect(duelCoins("draw", false, 10)).toBe(15);
  });
  it("recompensa diária, vídeo e baús", () => {
    expect([...LOGIN_REWARDS]).toEqual([10, 15, 20, 25, 30, 40, 100]);
    expect(REWARDED.coins).toBeGreaterThan(economy.duel.win);
    expect(economy.chest).toEqual([30, 45, 60, 80, 100]);
  });
  it("dobrar o vídeo usa o que a partida pagou de fato", () => {
    const base = {
      result: "win" as const,
      daily: false,
      online: false,
      unpaid: true,
      tutorial: false,
    };
    expect(doubleableCoins({ ...base, paid: 10 })).toBe(10);
    expect(doubleableCoins(base)).toBe(30);
  });
});

describe("limite de vitórias cheias no fim da partida", () => {
  const puzzle = levels[0];
  const engine = new PuzzleEngine(puzzle);
  const won = (): Session => {
    const s = engine.start("seed", "facil");
    const keys = puzzle.words.flatMap((w) => positions(w).map((c) => c.key));
    return {
      ...s,
      locked: [...new Set([...s.locked, ...keys])],
      scores: { p: 30, ai: 5 },
    };
  };
  const ctx = (key: string, date = "2026-12-07") => ({
    engine,
    puzzleId: puzzle.id,
    sessionKey: key,
    daily: false,
    casual: true,
    date,
  });
  const player = (over: Partial<Player>): Player => ({
    ...initialPlayer,
    coins: 0,
    ...over,
  });

  it("conta as vitórias do dia e paga 10 a partir da 11ª", () => {
    let p = player({ paidWins: { date: "2026-12-07", count: 9 } });
    p = settleSession(p, won(), 0, ctx("a"));
    expect(p.coins).toBe(30);
    expect(p.paidWins).toEqual({ date: "2026-12-07", count: 10 });
    expect(p.sessions.a.paid).toBe(30);
    p = settleSession(p, won(), 0, ctx("b"));
    expect(p.coins).toBe(40);
    expect(p.sessions.b.paid).toBe(10);
  });
  it("o limite volta no dia seguinte", () => {
    const p0 = player({ paidWins: { date: "2026-12-06", count: 40 } });
    const p = settleSession(p0, won(), 0, ctx("c"));
    expect(p.coins).toBe(30);
    expect(p.paidWins).toEqual({ date: "2026-12-07", count: 1 });
  });
});
