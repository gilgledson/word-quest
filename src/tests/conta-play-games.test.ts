import { describe, expect, it } from "vitest";
import { accountScore, keepAccount } from "../../functions/account.js";
import { afterAccountSwitch } from "../game/accountSwitch";
import { initialPlayer, type Player } from "../services/repository";

// Conta ligada ao Play Games: quando o mesmo jogador tem duas contas, fica a de maior progresso.
describe("Qual conta fica", () => {
  it("a liga mais alta vence, mesmo com menos XP na semana", () => {
    expect(
      keepAccount(
        { tier: "bronze", weekXp: 5000 },
        { tier: "prata", weekXp: 0 },
      ),
    ).toBe("caller");
  });
  it("na mesma liga, decide o XP da semana; depois vitórias, palavras e amigos", () => {
    expect(
      keepAccount(
        { tier: "prata", weekXp: 1920 },
        { tier: "prata", weekXp: 300 },
      ),
    ).toBe("linked");
    expect(
      keepAccount({ duelWins: 3, words: 900 }, { duelWins: 4, words: 10 }),
    ).toBe("caller");
    expect(keepAccount({ friends: 1 }, { friends: 2 })).toBe("caller");
  });
  it("no empate fica a já ligada (nenhum aparelho fica trocando)", () => {
    expect(keepAccount({}, {})).toBe("linked");
    expect(keepAccount({ tier: "ouro" }, { tier: "ouro" })).toBe("linked");
  });
  it("valores estranhos contam como zero", () => {
    expect(
      accountScore({ tier: "lenda", weekXp: -4, duelWins: NaN, words: 2 }),
    ).toEqual([0, 0, 0, 2, 0]);
  });
});

describe("Aparelho que passou para a outra conta", () => {
  const NOW = Date.parse("2026-12-01T15:00:00Z");
  const player = (): Player => ({
    ...structuredClone(initialPlayer),
    coins: 500,
    stars: { "1-1": 3 },
    league: {
      week: "2026-11-30",
      xp: 80,
      sent: 80,
      seat: { tier: "bronze", group: "pt-3" },
    },
    leagueTier: "bronze",
    leagueSeen: "2026-11-16",
    onlineMatches: ["AAA111", "BBB222"],
    wagers: { AAA111: 30, BBB222: 20 },
  });
  it("segue a liga da conta nova, sem reenviar XP e sem pagar a semana passada de novo", () => {
    const p = afterAccountSwitch(
      player(),
      {
        tier: "prata",
        league: { week: "2026-11-30", tier: "prata", group: "1", xp: 1920 },
      },
      NOW,
    );
    expect(p.league).toEqual({
      week: "2026-11-30",
      xp: 1920,
      sent: 1920,
      seat: { tier: "prata", group: "1" },
    });
    expect(p.leagueTier).toBe("prata");
    expect(p.leagueSeen).toBe("2026-11-23");
  });
  it("conta nova que ainda não jogou a semana: a liga recomeça do zero", () => {
    const p = afterAccountSwitch(player(), { tier: "ouro" }, NOW);
    expect(p.league).toBeUndefined();
    expect(p.leagueTier).toBe("ouro");
  });
  it("o progresso do aparelho fica; duelos da conta antiga saem e as apostas voltam", () => {
    const p = afterAccountSwitch(player(), { tier: "prata" }, NOW);
    expect(p.stars).toEqual({ "1-1": 3 });
    expect(p.coins).toBe(550);
    expect(p.onlineMatches).toBeUndefined();
    expect(p.wagers).toBeUndefined();
  });
});
