/** Bots do Construtor com os dicionários reais (quando gerados nesta máquina) e com a lista de teste. */
import { describe, expect, it } from "vitest";
import {
  auditTiles,
  createGame,
  exchange,
  pass,
  play,
} from "../../game/builder/game";
import { makeConfig } from "../../game/builder/config";
import { chooseBotAction, BOT_PROFILES } from "../../game/builder/bot";
import { generateMoves } from "../../game/builder/movegen";
import { seeded } from "../../game/builder/rng";
import type { BotLevel, PresetId } from "../../game/builder/types";
import type { DawgValidator } from "../../game/builder/dictionary";
import { dawgDict, realDict } from "./helpers";

function match(
  dict: DawgValidator,
  lang: "pt" | "es" | "en" | "fr",
  seed: string,
  preset: PresetId,
  levels: [BotLevel, BotLevel],
) {
  let s = createGame(makeConfig(preset, { lang }), seed, dict.version);
  const rand = seeded(seed, "bot");
  let plays = 0;
  let slowest = 0;
  for (let guard = 0; guard < 500 && s.status === "playing"; guard++) {
    const p = s.turn;
    const view = {
      board: s.board,
      rack: s.racks[p],
      bagCount: s.bag.length,
      config: { ...s.config, difficulty: levels[p] },
    };
    const t0 = performance.now();
    const act = chooseBotAction(view, dict, rand);
    slowest = Math.max(slowest, performance.now() - t0);
    // só usa peças da própria mão
    if (act.kind === "play")
      for (const pl of act.placements)
        expect(s.racks[p].some((t) => t.id === pl.tileId)).toBe(true);
    const r =
      act.kind === "play"
        ? play(s, p, act.placements, dict)
        : act.kind === "exchange"
          ? exchange(s, p, act.tileIds)
          : pass(s, p);
    expect(r.ok, `ação recusada: ${!r.ok && r.error}`).toBe(true);
    if (!r.ok) break;
    if (act.kind === "play") plays++;
    s = r.state;
    expect(auditTiles(s).ok).toBe(true);
  }
  return { s, plays, slowest };
}

describe("bot com a lista de teste", () => {
  it("joga palavras válidas e termina a partida", () => {
    const { s, plays } = match(dawgDict(), "pt", "lista", "rapida", [
      "intermediario",
      "intermediario",
    ]);
    expect(s.status).toBe("finished");
    expect(plays).toBeGreaterThan(0);
  });

  it("gerador respeita as verificações cruzadas (nenhuma candidata inválida)", () => {
    const d = dawgDict();
    const s = createGame(makeConfig("normal"), "cx", d.version);
    const cands = generateMoves(s.board, s.racks[0], d, s.config);
    for (const c of cands) expect(c.analysis.error).toBeNull();
  });
});

describe.each(["pt", "es", "en", "fr"] as const)(
  "partidas completas com o dicionário real (%s)",
  (lang) => {
    const dict = realDict(lang);
    it.skipIf(!dict)(
      "bot × bot em todas as dificuldades, dentro do orçamento de tempo",
      () => {
        const pairs: [BotLevel, BotLevel][] = [
          ["iniciante", "facil"],
          ["intermediario", "dificil"],
          ["especialista", "intermediario"],
        ];
        for (const [i, levels] of pairs.entries()) {
          const { s, plays, slowest } = match(
            dict!,
            lang,
            `${lang}-${i}`,
            (["rapida", "normal", "avancada"] as const)[i],
            levels,
          );
          expect(s.status).toBe("finished");
          console.log(
            lang,
            levels.join("×"),
            "jogadas",
            plays,
            "placar",
            s.scores.join("-"),
            "fim",
            s.endReason,
            "mais lenta",
            slowest.toFixed(0),
            "ms",
          );
          expect(plays).toBeGreaterThan(4);
          // orçamento do perfil + folga para a análise final (o aparelho fraco é medido no moto g14)
          expect(slowest).toBeLessThan(
            Math.max(...levels.map((l) => BOT_PROFILES[l].budgetMs)) + 400,
          );
        }
      },
      120_000,
    );

    it.skipIf(!dict)(
      "especialista ganha do iniciante na maioria das partidas",
      () => {
        let wins = 0;
        for (let i = 0; i < 6; i++) {
          const { s } = match(
            dict!,
            lang,
            `forca-${lang}-${i}`,
            "rapida",
            i % 2
              ? ["especialista", "iniciante"]
              : ["iniciante", "especialista"],
          );
          const expert = i % 2 ? 0 : 1;
          if (s.winner === expert) wins++;
        }
        expect(wins).toBeGreaterThanOrEqual(4);
      },
      120_000,
    );
  },
);

describe("custo da prova das letras que sobram (dicionário real)", () => {
  const dict = realDict("pt");
  it.skipIf(!dict)(
    "no meio de partidas 9×9, responde rápido e sem 'unknown'",
    async () => {
      const { leftoverAvailability } =
        await import("../../game/builder/endgame");
      for (let g = 0; g < 5; g++) {
        let s = createGame(
          makeConfig("avancada", { lang: "pt" }),
          `sobra-${g}`,
          dict!.version,
        );
        const rand = seeded(`sobra-${g}`, "bot");
        for (let i = 0; i < 12 && s.status === "playing"; i++) {
          const act = chooseBotAction(
            {
              board: s.board,
              rack: s.racks[s.turn],
              bagCount: s.bag.length,
              config: s.config,
            },
            dict!,
            rand,
          );
          const r =
            act.kind === "play"
              ? play(s, s.turn, act.placements, dict!)
              : pass(s, s.turn);
          if (!r.ok) break;
          s = r.state;
        }
        const t0 = performance.now();
        const res = leftoverAvailability(s, dict!, 1500);
        const ms = performance.now() - t0;
        console.log(
          "sobra",
          g,
          res,
          `${ms.toFixed(0)} ms`,
          "peças sobrando",
          s.racks.flat().length + s.bag.length,
        );
        expect(res).not.toBe("unknown");
        expect(ms).toBeLessThan(800);
      }
    },
    60_000,
  );
});
