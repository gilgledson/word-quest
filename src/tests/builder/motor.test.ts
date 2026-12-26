/** Motor do Construtor: saco finito, reposição, troca, passar, fase final, fim e conservação das peças. */
import { describe, expect, it } from "vitest";
import {
  auditTiles,
  createGame,
  exchange,
  pass,
  play,
  resign,
  toPublic,
  ConfigError,
} from "../../game/builder/game";
import {
  composition,
  letterPoints,
  makeConfig,
  PRESETS,
  validateConfig,
  VOWELS,
} from "../../game/builder/config";
import { cellKey, center, premiumLayout } from "../../game/builder/board";
import { chooseBotAction } from "../../game/builder/bot";
import { seeded } from "../../game/builder/rng";
import type { BuilderState, PresetId } from "../../game/builder/types";
import { dawgDict, WORDS_PT } from "./helpers";

const dict = dawgDict();

describe("configuração e saco", () => {
  it.each(Object.keys(PRESETS) as PresetId[])(
    "preset %s é válido e fecha o total",
    (p) => {
      const c = makeConfig(p);
      expect(validateConfig(c)).toEqual([]);
      for (const lang of ["pt", "es", "en", "fr"] as const) {
        const comp = composition(lang, c.totalTiles);
        expect(Object.values(comp).reduce((a, b) => a + b, 0)).toBe(
          c.totalTiles,
        );
        const v = Object.entries(comp).reduce(
          (a, [l, n]) => a + (VOWELS[lang].includes(l) ? n : 0),
          0,
        );
        expect(v / c.totalTiles).toBeGreaterThanOrEqual(0.4);
        expect(v / c.totalTiles).toBeLessThanOrEqual(0.48);
      }
    },
  );

  it("espanhol tem Ñ no saco normal", () => {
    expect(composition("es", 70)["Ñ"]).toBeGreaterThan(0);
  });

  it("recusa configurações impossíveis", () => {
    expect(validateConfig(makeConfig("rapida", { totalTiles: 14 }))).toContain(
      "too_few_tiles",
    );
    expect(validateConfig(makeConfig("rapida", { totalTiles: 60 }))).toContain(
      "too_many_tiles",
    );
    expect(validateConfig(makeConfig("normal", { boardSize: 10 }))).toContain(
      "board_size",
    );
    expect(() =>
      createGame(makeConfig("rapida", { totalTiles: 10 }), "s"),
    ).toThrow(ConfigError);
  });

  it("distribui: 1 no centro (vogal), 7 para cada um e o resto no saco", () => {
    const s = createGame(makeConfig("normal"), "semente");
    const mid = center(9);
    const first = s.board.tiles[cellKey(mid, mid)];
    expect(VOWELS.pt).toContain(first.letter);
    expect(Object.keys(s.board.tiles)).toHaveLength(1);
    expect(s.racks.map((r) => r.length)).toEqual([7, 7]);
    expect(s.bag).toHaveLength(35);
    expect(auditTiles(s).ok).toBe(true);
  });

  it.each([24, 30, 40, 70, 100])("total configurável: %i peças", (total) => {
    const size = total <= 30 ? 7 : total <= 40 ? 9 : total <= 70 ? 11 : 13;
    const s = createGame(
      makeConfig("normal", { totalTiles: total, boardSize: size }),
      "x",
    );
    expect(auditTiles(s)).toMatchObject({ ok: true, count: total });
    expect(s.bag.length).toBe(total - 1 - 14);
  });

  it("modo solo: uma mão só", () => {
    const s = createGame(makeConfig("rapida", { players: 1 }), "solo");
    expect(s.racks).toHaveLength(1);
    expect(s.bag.length).toBe(30 - 1 - 7);
  });

  it("mesma semente, mesma partida; semente diferente, saco diferente", () => {
    const a = createGame(makeConfig("normal"), "abc");
    const b = createGame(makeConfig("normal"), "abc");
    const c = createGame(makeConfig("normal"), "abd");
    expect(a.bag.map((t) => t.letter).join("")).toBe(
      b.bag.map((t) => t.letter).join(""),
    );
    expect(a.bag.map((t) => t.letter).join("")).not.toBe(
      c.bag.map((t) => t.letter).join(""),
    );
  });

  it("casas especiais simétricas e o centro livre", () => {
    const p = premiumLayout(11, "classic");
    expect(p[cellKey(5, 5)]).toBeUndefined();
    expect(p[cellKey(0, 0)]).toBe("3P");
    expect(p[cellKey(10, 10)]).toBe("3P");
    expect(
      Object.values(premiumLayout(7, "light")).every(
        (x) => x === "2L" || x === "2P",
      ),
    ).toBe(true);
    expect(premiumLayout(9, "none")).toEqual({});
  });
});

/** Estado controlado: centro A, mãos e saco escolhidos (o total da partida = letras dadas). */
function rigged(
  rack0: string,
  rack1: string,
  bagLetters: string,
  opts: Partial<ReturnType<typeof makeConfig>> = {},
): BuilderState {
  const letters = "A" + rack0 + rack1 + bagLetters;
  const size = opts.boardSize ?? 11;
  const s = createGame(
    makeConfig(size === 7 ? "rapida" : "normal", { boardSize: size }),
    "r",
  );
  const all = [...letters].map((letter, i) => ({
    id: `t${i}`,
    letter,
    points: letterPoints("pt", letter),
  }));
  s.config = { ...s.config, ...opts, totalTiles: letters.length };
  const mid = center(s.config.boardSize);
  s.board.tiles = { [cellKey(mid, mid)]: all[0] };
  s.racks = [
    all.slice(1, 1 + rack0.length),
    all.slice(1 + rack0.length, 1 + rack0.length + rack1.length),
  ];
  s.bag = all.slice(1 + rack0.length + rack1.length);
  s.finalPhase = s.bag.length === 0;
  return s;
}

describe("jogadas, reposição e turnos", () => {
  it("joga CASA a partir do A do centro, repõe da mão e passa a vez", () => {
    const s = rigged("CSAEEEE", "MOREEEE", "TTTTTTTT");
    const mid = 5;
    const [c, sT, a] = [s.racks[0][0], s.racks[0][1], s.racks[0][2]];
    // C A S A: C em (5,4), A centro, S (5,6), A (5,7)
    const r = play(
      s,
      0,
      [
        { tileId: c.id, row: mid, col: 4 },
        { tileId: sT.id, row: mid, col: 6 },
        { tileId: a.id, row: mid, col: 7 },
      ],
      dict,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.analysis!.words.map((w) => w.text)).toEqual(["CASA"]);
    expect(r.state.racks[0]).toHaveLength(7);
    expect(r.state.bag.length).toBe(s.bag.length - 3);
    expect(r.state.turn).toBe(1);
    expect(r.state.scores[0]).toBeGreaterThan(0);
    expect(auditTiles(r.state).ok).toBe(true);
    // o estado antigo não mudou
    expect(s.racks[0]).toHaveLength(7);
    expect(Object.keys(s.board.tiles)).toHaveLength(1);
  });

  it("jogada inválida não muda nada (peças, pontos, turno, saco)", () => {
    const s = rigged("CSXEEEE", "MOREEEE", "TTTT");
    const before = JSON.stringify(s);
    const r = play(s, 0, [{ tileId: s.racks[0][2].id, row: 5, col: 6 }], dict);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
  });

  it("fora da vez é recusado", () => {
    const s = rigged("CSAEEEE", "MOREEEE", "TTTT");
    expect(pass(s, 1)).toMatchObject({ ok: false, error: "not_your_turn" });
  });

  it("reposição parcial quando o saco tem menos que o necessário", () => {
    const s = rigged("CSAEEEE", "MOREEEE", "TT", { totalTiles: 17 });
    const r = play(
      s,
      0,
      [
        { tileId: s.racks[0][0].id, row: 5, col: 4 },
        { tileId: s.racks[0][1].id, row: 5, col: 6 },
        { tileId: s.racks[0][2].id, row: 5, col: 7 },
      ],
      dict,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.bag).toHaveLength(0);
    expect(r.state.racks[0]).toHaveLength(6); // 4 que sobraram + 2 do saco
    expect(r.state.finalPhase).toBe(true);
    expect(r.state.status).toBe("playing"); // ninguém está sem peças
    expect(auditTiles(r.state).ok).toBe(true);
  });

  it("saco vazio e jogador sem peças encerra (regra padrão)", () => {
    const s = rigged("CSA", "MOR", "", {
      totalTiles: 7,
      rackSize: 3,
      boardSize: 7,
    });
    expect(s.bag).toHaveLength(0);
    expect(s.finalPhase).toBe(true);
    const r = play(
      s,
      0,
      [
        { tileId: s.racks[0][0].id, row: 3, col: 2 },
        { tileId: s.racks[0][1].id, row: 3, col: 4 },
        { tileId: s.racks[0][2].id, row: 3, col: 5 },
      ],
      dict,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.status).toBe("finished");
    expect(r.state.endReason).toBe("bag");
    expect(r.state.winner).toBe(0);
  });

  it("saco vazio com peças nas duas mãos: a partida continua na fase final", () => {
    const s = rigged("CSAEEEE", "MOREEEE", "", { totalTiles: 15 });
    expect(s.finalPhase).toBe(true);
    const r = pass(s, 0);
    expect(r.ok && r.state.status).toBe("playing");
  });

  it("4 turnos seguidos sem pontuar (passar e trocar) encerram; empate se os pontos forem iguais", () => {
    let s = rigged("CSAEEEE", "MOREEEE", "TTTTTTTTTTTT");
    let r = pass(s, 0);
    s = (r as { state: BuilderState }).state;
    r = exchange(s, 1, [s.racks[1][0].id]);
    expect(r.ok).toBe(true);
    s = (r as { state: BuilderState }).state;
    expect(auditTiles(s).ok).toBe(true);
    r = pass(s, 0);
    s = (r as { state: BuilderState }).state;
    expect(s.status).toBe("playing");
    r = pass(s, 1);
    s = (r as { state: BuilderState }).state;
    expect(s.status).toBe("finished");
    expect(s.endReason).toBe("scoreless");
    expect(s.winner).toBe(-1);
  });

  it("uma jogada válida zera a contagem de turnos sem pontuar", () => {
    let s = rigged("CSAEEEE", "MOREEEE", "TTTTTTTT");
    s = (pass(s, 0) as { state: BuilderState }).state;
    s = (pass(s, 1) as { state: BuilderState }).state;
    expect(s.scorelessTurns).toBe(2);
    const r = play(
      s,
      0,
      [
        { tileId: s.racks[0][0].id, row: 5, col: 4 },
        { tileId: s.racks[0][1].id, row: 5, col: 6 },
        { tileId: s.racks[0][2].id, row: 5, col: 7 },
      ],
      dict,
    );
    expect(r.ok && r.state.scorelessTurns).toBe(0);
  });

  it("troca: precisa de peças no saco, devolve as antigas e mantém o total", () => {
    const s = rigged("CSAEEEE", "MOREEEE", "TT", { totalTiles: 17 });
    expect(
      exchange(
        s,
        0,
        s.racks[0].slice(0, 3).map((t) => t.id),
      ),
    ).toMatchObject({ ok: false, error: "bag_too_small" });
    const r = exchange(
      s,
      0,
      s.racks[0].slice(0, 2).map((t) => t.id),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.bag).toHaveLength(2);
    expect(r.state.racks[0]).toHaveLength(7);
    expect(auditTiles(r.state).ok).toBe(true);
    expect(exchange(s, 0, ["nao-existe"])).toMatchObject({
      ok: false,
      error: "bad_exchange",
    });
  });

  it("desistir dá a vitória ao outro", () => {
    const s = rigged("CSAEEEE", "MOREEEE", "TT");
    const r = resign(s, 0);
    expect(r.ok && r.state.winner).toBe(1);
    expect(r.ok && r.state.endReason).toBe("resign");
    expect(resign((r as { state: BuilderState }).state, 1)).toMatchObject({
      ok: false,
      error: "finished",
    });
  });

  it("regras alternativas de fim: assim que esvazia e rodada final", () => {
    const base = rigged("CSAEEEE", "MOREEEE", "TT", {
      totalTiles: 17,
      endCondition: "bag_empty",
    });
    const mv = [
      { tileId: base.racks[0][0].id, row: 5, col: 4 },
      { tileId: base.racks[0][1].id, row: 5, col: 6 },
      { tileId: base.racks[0][2].id, row: 5, col: 7 },
    ];
    const r1 = play(base, 0, mv, dict);
    expect(r1.ok && r1.state.status).toBe("finished");
    const fr = rigged("CSAEEEE", "MOREEEE", "TT", {
      totalTiles: 17,
      endCondition: "bag_empty_final_round",
    });
    let s = (
      play(
        fr,
        0,
        mv.map((m, i) => ({ ...m, tileId: fr.racks[0][i].id })),
        dict,
      ) as { state: BuilderState }
    ).state;
    expect(s.status).toBe("playing");
    s = (pass(s, 1) as { state: BuilderState }).state;
    expect(s.status).toBe("playing");
    s = (pass(s, 0) as { state: BuilderState }).state;
    expect(s.status).toBe("finished");
  });

  it("dados públicos não trazem as mãos, a ordem do saco nem a semente", () => {
    const pub = toPublic(createGame(makeConfig("normal"), "segredo"));
    const text = JSON.stringify(pub);
    expect(text).not.toContain("segredo");
    expect(pub).not.toHaveProperty("bag");
    expect(pub).not.toHaveProperty("racks");
    expect(pub.bagCount).toBe(35);
    expect(pub.rackCounts).toEqual([7, 7]);
  });
});

/** Partida inteira bot × bot, conferindo a conservação das peças a cada passo. */
export function botGame(seed: string, preset: PresetId, words = WORDS_PT) {
  const d = words === WORDS_PT ? dict : dawgDict(words);
  const levels = ["iniciante", "especialista"] as const;
  let s = createGame(
    makeConfig(preset, { difficulty: "intermediario" }),
    seed,
    d.version,
  );
  const rand = seeded(seed, "bot");
  const audits: boolean[] = [];
  for (let guard = 0; guard < 400 && s.status === "playing"; guard++) {
    const p = s.turn;
    const view = {
      board: s.board,
      rack: s.racks[p],
      bagCount: s.bag.length,
      config: { ...s.config, difficulty: levels[p] },
    };
    const act = chooseBotAction(view, d, rand);
    const r =
      act.kind === "play"
        ? play(s, p, act.placements, d)
        : act.kind === "exchange"
          ? exchange(s, p, act.tileIds)
          : pass(s, p);
    if (!r.ok) throw new Error(`bot fez jogada recusada: ${r.error}`);
    s = r.state;
    audits.push(auditTiles(s).ok);
  }
  return { s, audits };
}

describe("invariante: tabuleiro + mãos + saco = total", () => {
  it("em 60 partidas bot × bot nunca cria nem perde peças", () => {
    for (let i = 0; i < 60; i++) {
      const preset = (["rapida", "facil", "normal"] as const)[i % 3];
      const { s, audits } = botGame(`inv-${i}`, preset);
      expect(audits.every(Boolean)).toBe(true);
      expect(s.status).toBe("finished");
    }
  }, 60_000);
});
