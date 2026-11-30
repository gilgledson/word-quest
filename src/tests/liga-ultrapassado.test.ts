import { describe, expect, it } from "vitest";
import { PASSED_NOTICES_PER_DAY, passedBy } from "../../functions/league.js";
import { LEAGUE_ROUTE, messageFor } from "../../functions/lib.js";

// Aviso "fulano passou você na liga" (Function leaguePassedNotice): quem é avisado e o texto.
const group = [
  { uid: "ana", xp: 800, at: 1 },
  { uid: "bia", xp: 600, at: 2 },
  { uid: "caio", xp: 500, at: 3 },
  { uid: "duda", xp: 300, at: 4 },
  { uid: "gil", xp: 250, at: 5 },
];

describe("quem foi ultrapassado na liga", () => {
  it("avisa só quem estava à frente e ficou atrás, na ordem da classificação", () => {
    // Gil vai de 250 para 650: passa Duda, Caio e Bia; Ana continua na frente.
    expect(
      passedBy("gil", { xp: 250, at: 5 }, { xp: 650, at: 9 }, group),
    ).toEqual(["bia", "caio", "duda"]);
  });
  it("XP que não passa ninguém não avisa", () => {
    expect(
      passedBy("gil", { xp: 250, at: 5 }, { xp: 290, at: 9 }, group),
    ).toEqual([]);
  });
  it("XP que não subiu (ou caiu) não avisa", () => {
    expect(
      passedBy("gil", { xp: 250, at: 5 }, { xp: 250, at: 9 }, group),
    ).toEqual([]);
  });
  it("empatar não é passar: no empate fica à frente quem chegou antes", () => {
    expect(
      passedBy("gil", { xp: 250, at: 5 }, { xp: 300, at: 9 }, group),
    ).toEqual([]);
  });
  it("primeira linha da semana (sem antes) passa quem tem menos", () => {
    const rows = [
      { uid: "ana", xp: 100, at: 1 },
      { uid: "bia", xp: 40, at: 2 },
    ];
    expect(passedBy("gil", null, { xp: 50, at: 9 }, rows)).toEqual(["bia"]);
  });
  it("quem tem XP 0 (ou inválido) não é avisado", () => {
    const rows = [
      { uid: "ana", xp: 0, at: 1 },
      { uid: "bia", xp: 999_999, at: 2 },
    ];
    expect(passedBy("gil", { xp: 10 }, { xp: 50, at: 9 }, rows)).toEqual([]);
  });
  it("no máximo 2 avisos por jogador por dia", () => {
    expect(PASSED_NOTICES_PER_DAY).toBe(2);
  });
});

describe("texto do aviso de ultrapassagem", () => {
  const notice = {
    uid: "bia",
    kind: "leaguePassed" as const,
    code: "liga-2026-11-30",
    rival: "Gil",
    route: LEAGUE_ROUTE,
  };
  it("nos três idiomas, com o nome de quem passou", () => {
    expect(messageFor(notice, "pt")).toEqual({
      title: "Gil passou você na liga!",
      body: "Jogue uma partida para recuperar sua posição.",
    });
    expect(messageFor(notice, "en").title).toBe(
      "Gil passed you in the league!",
    );
    expect(messageFor(notice, "es").title).toBe("¡Gil te pasó en la liga!");
  });
  it("o toque abre a liga", () => {
    expect(LEAGUE_ROUTE).toBe("/liga");
  });
});
