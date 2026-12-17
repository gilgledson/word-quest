/** Fim antecipado do Construtor: tabuleiro cheio, bloqueado, ninguém com jogada e busca incompleta. */
import { describe, expect, it } from "vitest";
import { cellKey } from "../../game/builder/board";
import { letterPoints, makeConfig } from "../../game/builder/config";
import {
  boardCapacity,
  isStructurallyBlocked,
  leftoverAvailability,
  moveAvailability,
  nobodyCanPlay,
  structuralEnd,
} from "../../game/builder/endgame";
import {
  auditTiles,
  checkEnd,
  createGame,
  pass,
  play,
} from "../../game/builder/game";
import type { BuilderState, Tile } from "../../game/builder/types";
import {
  actNode,
  claimNode,
  createNode,
  joinNode,
} from "../../../functions/builderOnline.js";
import { saveGame, settleGame } from "../../features/builder/localGames";
import { initialPlayer } from "../../services/repository";
import { boardFrom, dawgDict } from "./helpers";

const dict = dawgDict();
const cfg = { rackSize: 7, fullRackBonus: 30, minWordLength: 2 };
let n = 0;
const T = (letter: string): Tile => ({
  id: `z${n++}`,
  letter,
  points: letterPoints("pt", letter),
});

/**
 * Partida 7×7 montada à mão: `rows` desenha o tabuleiro ("." vazio), as mãos e o saco são dados.
 * O total da partida passa a ser exatamente o que está em jogo (a conservação continua valendo).
 */
function rig(
  rows: string[],
  racks: string[],
  bag = "",
  players: 1 | 2 = 2,
): BuilderState {
  const s = createGame(makeConfig("rapida", { players }), "fim");
  s.board.tiles = {};
  s.board.premiums = {};
  rows.forEach((line, r) =>
    [...line].forEach(
      (ch, c) => ch !== "." && (s.board.tiles[cellKey(r, c)] = T(ch)),
    ),
  );
  s.racks = racks.map((r) => [...r].map(T));
  s.bag = [...bag].map(T);
  s.finalPhase = s.bag.length === 0;
  s.config = {
    ...s.config,
    totalTiles:
      Object.keys(s.board.tiles).length + s.racks.flat().length + s.bag.length,
  };
  return s;
}
const Q7 = "QQQQQQQ";
/** 7×7 todo de Q (nenhuma palavra com Q no dicionário de teste) com uma janela de casas vazias. */
const walled = (patch: Record<number, string>) =>
  Array.from({ length: 7 }, (_, r) => patch[r] ?? Q7);

describe("nível 1: capacidade", () => {
  it("1. tabuleiro completamente preenchido encerra na hora", () => {
    const s = rig(walled({}), ["AS", "OS"], "EEE");
    expect(boardCapacity(s.board)).toMatchObject({
      total: 49,
      empty: 0,
      fillPct: 100,
    });
    expect(structuralEnd(s.board, null)).toBe("board_full");
    const end = checkEnd(s, { dict })!;
    expect(end.endReason).toBe("board_full");
    expect(end.status).toBe("finished");
  });

  it("3/10/11. uma casa vazia na borda que amplia CASA → CASAS com uma peça só", () => {
    // 5×5 cheio, menos o canto (4,4): CASA na linha de baixo e na coluna da direita
    const b = boardFrom(["QQQQC", "QQQQA", "QQQQS", "QQQQA", "CASA."], 5);
    expect(boardCapacity(b).empty).toBe(1);
    expect(isStructurallyBlocked(b, dict)).toBe(false);
    expect(structuralEnd(b, dict)).toBeNull();
    // uma peça só forma CASAS na horizontal E na vertical, encostada nas bordas
    expect(moveAvailability(b, [T("S")], dict, cfg)).toBe("available");
    expect(moveAvailability(b, [T("O")], dict, cfg)).toBe("impossible");
  });
});

describe("nível 2: estrutura", () => {
  it("2/4. casas vazias, mas todo cruzamento seria inválido: bloqueado (mesmo com letras no saco)", () => {
    const s = rig(walled({ 3: "QQQ.QQQ" }), ["AS", "OS"], "EEEEEE");
    expect(boardCapacity(s.board).empty).toBe(1);
    // na casa vazia, "Q?Q" na horizontal e na vertical: nenhuma letra forma palavra
    expect(isStructurallyBlocked(s.board, dict)).toBe(true);
    expect(structuralEnd(s.board, dict)).toBe("board_blocked");
  });

  it("8. encerra antes do saco acabar quando o bloqueio é comprovado", () => {
    const s = rig(walled({ 3: "QQQ.QQQ" }), ["AS", "OS"], "EEEEEE");
    const r = pass(s, 0, { dict });
    expect(r.ok && r.state.status).toBe("finished");
    expect(r.ok && r.state.endReason).toBe("board_blocked");
    expect(r.ok && r.state.bag.length).toBe(6);
    expect(r.ok && auditTiles(r.state).ok).toBe(true);
    expect(r.ok && r.state.summary).toMatchObject({
      reason: "board_blocked",
      bagLeft: 6,
      emptyCells: 1,
      fillPct: 98,
    });
  });

  it("casa de conexão aberta numa direção não é bloqueio, mesmo que a mão não sirva", () => {
    const s = rig(["CASA"], ["QQ"]);
    expect(isStructurallyBlocked(s.board, dict)).toBe(false);
    expect(moveAvailability(s.board, s.racks[0], dict, cfg)).toBe("impossible");
  });
});

describe("nível 3: jogadas com as mãos", () => {
  it("5. só o jogador da vez sem jogada: a partida segue e o outro joga", () => {
    const s = rig(["CASA"], ["QQ", "S"], "EEE");
    expect(moveAvailability(s.board, s.racks[0], dict, cfg)).toBe("impossible");
    expect(moveAvailability(s.board, s.racks[1], dict, cfg)).toBe("available");
    const r = pass(s, 0, {
      dict,
      nobodyCanPlay: (x) => nobodyCanPlay(x, dict),
    });
    expect(r.ok && r.state.status).toBe("playing");
    const r2 = play(
      (r as { state: BuilderState }).state,
      1,
      [{ tileId: s.racks[1][0].id, row: 0, col: 4 }],
      dict,
    );
    expect(r2.ok).toBe(true);
  });

  it("6. ninguém com jogada, mas o saco ainda permite trocar: a partida segue", () => {
    const s = rig(["CASA"], ["QQ", "QQ"], "SSS");
    expect(nobodyCanPlay(s, dict)).toBe(false);
    const r = pass(s, 0, {
      dict,
      nobodyCanPlay: (x) => nobodyCanPlay(x, dict),
    });
    expect(r.ok && r.state.status).toBe("playing");
  });

  it("7. ninguém com jogada e saco vazio: encerra por 'sem palavras possíveis'", () => {
    const s = rig(["CASA"], ["QQ", "QQ"]);
    expect(nobodyCanPlay(s, dict)).toBe(true);
    const r = pass(s, 0, {
      dict,
      nobodyCanPlay: (x) => nobodyCanPlay(x, dict),
    });
    expect(r.ok && r.state.endReason).toBe("no_moves");
  });

  it("9. busca interrompida pelo limite de tempo responde 'unknown' e não encerra", () => {
    const s = rig(["CASA"], ["QQ", "QQ"]);
    expect(moveAvailability(s.board, s.racks[0], dict, cfg, 1e-9)).toBe(
      "unknown",
    );
    expect(nobodyCanPlay(s, dict, 1e-9)).toBe(false);
    const r = pass(s, 0, {
      dict,
      nobodyCanPlay: (x) => nobodyCanPlay(x, dict, 1e-9),
    });
    expect(r.ok && r.state.status).toBe("playing");
  });
});

describe("resultado do fim antecipado", () => {
  const blocked = (scores: number[], players: 1 | 2 = 2) => {
    const s = rig(
      walled({ 3: "QQQ.QQQ" }),
      players === 1 ? ["AS"] : ["AS", "OS"],
      "EE",
      players,
    );
    s.scores = scores;
    return checkEnd(s, { dict })!;
  };
  it("12. vence quem tem mais pontos (sem desconto das letras na mão)", () => {
    const end = blocked([12, 30]);
    expect(end.winner).toBe(1);
    expect(end.scores).toEqual([12, 30]);
  });
  it("13. pontos iguais: empate", () => {
    expect(blocked([20, 20]).winner).toBe(-1);
  });
  it("14. modo solo também encerra", () => {
    const end = blocked([44], 1);
    expect(end.status).toBe("finished");
    expect(end.winner).toBe(-1);
    expect(end.endReason).toBe("board_blocked");
  });
  it("16. prêmio local pago uma vez só depois do fim antecipado", () => {
    const end = blocked([30, 10]);
    let p = saveGame({ ...initialPlayer, name: "Ana" }, "casual:1", {
      kind: "casual",
      me: 0,
      createdAt: 1,
      state: end,
    });
    p = settleGame(p, "casual:1");
    const coins = p.coins;
    expect(settleGame(p, "casual:1").coins).toBe(coins);
  });
});

describe("15/16. online: o servidor decide o fim e paga uma vez", () => {
  it("bloqueio comprovado na Function encerra a partida, grava o resultado e o prêmio uma vez só", () => {
    const made = createNode({
      code: "FIM234",
      host: { uid: "h", name: "H", avatar: "a" },
      lang: "pt",
      preset: "rapida",
      dictVersion: dict.version,
      seed: "x",
    }).node;
    const node = joinNode(made, { uid: "g", name: "G", avatar: "b" }).node;
    const st = JSON.parse(node.secret.state) as BuilderState;
    const rigged = rig(
      walled({ 3: "QQQ.QQQ" }),
      [
        st.racks[0].map((t) => t.letter).join(""),
        st.racks[1].map((t) => t.letter).join(""),
      ],
      "EE",
    );
    rigged.rev = st.rev;
    rigged.dictVersion = st.dictVersion;
    node.secret.state = JSON.stringify(rigged);
    node.players.g.rack = JSON.stringify(rigged.racks[0]);
    node.players.h.rack = JSON.stringify(rigged.racks[1]);
    const r = actNode(
      node,
      "g",
      { type: "pass", moveId: "fim-000001", expectedRev: st.rev, seq: 1 },
      dict,
    );
    expect(r.error).toBeUndefined();
    expect(r.node.meta.status).toBe("finished");
    expect(r.node.result.reason).toBe("board_blocked");
    expect(JSON.parse(r.node.public.json).summary.reason).toBe("board_blocked");
    const c1 = claimNode(r.node, "g", "claim-111111");
    expect(claimNode(c1.node, "g", "claim-222222").error).toBe(
      "already_claimed",
    );
  });
});

describe("letras que sobram não formam mais palavra (mesmo com letras no saco)", () => {
  it("mãos e saco só com letras que não encaixam: encerra antes do saco acabar", () => {
    const s = rig(["CASA"], ["QQ", "XZ"], "QXZ");
    expect(leftoverAvailability(s, dict)).toBe("impossible");
    expect(nobodyCanPlay(s, dict)).toBe(true);
    const r = pass(s, 0, {
      dict,
      nobodyCanPlay: (x) => nobodyCanPlay(x, dict),
    });
    expect(r.ok && r.state.status).toBe("finished");
    expect(r.ok && r.state.endReason).toBe("no_moves");
    expect(r.ok && r.state.bag.length).toBe(3);
    expect(r.ok && auditTiles(r.state).ok).toBe(true);
  });

  it("a letra que falta ainda está no saco: a partida segue (dá para trocar e pegá-la)", () => {
    const s = rig(["CASA"], ["QQ", "XZ"], "QSZ");
    expect(leftoverAvailability(s, dict)).toBe("available");
    expect(nobodyCanPlay(s, dict)).toBe(false);
  });

  it("uma jogada usa no máximo uma mão: a prova respeita o tamanho da mão", () => {
    // só AMOR existe; o A está no tabuleiro e M, O, R estão espalhados entre as mãos e o saco
    const only = dawgDict(["AMOR"], "so-amor");
    const s = rig(["A"], ["MQ", "OQ"], "R");
    s.config = { ...s.config, rackSize: 3 };
    expect(leftoverAvailability(s, only)).toBe("available");
    s.config = { ...s.config, rackSize: 2 };
    expect(leftoverAvailability(s, only)).toBe("impossible");
  });

  it("busca interrompida pelo tempo não encerra", () => {
    const s = rig(["CASA"], ["QQ", "XZ"], "QXZ");
    expect(leftoverAvailability(s, dict, 1e-9)).toBe("unknown");
    expect(nobodyCanPlay(s, dict, 1e-9)).toBe(false);
  });

  it("online: o servidor encerra quando as letras que sobram não formam palavra", () => {
    const made = createNode({
      code: "SOB234",
      host: { uid: "h", name: "H", avatar: "a" },
      lang: "pt",
      preset: "rapida",
      dictVersion: dict.version,
      seed: "y",
    }).node;
    const node = joinNode(made, { uid: "g", name: "G", avatar: "b" }).node;
    const st = JSON.parse(node.secret.state) as BuilderState;
    const rigged = rig(["...", "...", "...", "CASA"], ["QQ", "XZ"], "QXZ");
    rigged.rev = st.rev;
    rigged.dictVersion = st.dictVersion;
    node.secret.state = JSON.stringify(rigged);
    node.players.g.rack = JSON.stringify(rigged.racks[0]);
    node.players.h.rack = JSON.stringify(rigged.racks[1]);
    const r = actNode(
      node,
      "g",
      { type: "pass", moveId: "sobra-00001", expectedRev: st.rev, seq: 1 },
      dict,
    );
    expect(r.node.result.reason).toBe("no_moves");
    expect(Object.keys(r.node.rewards)).toHaveLength(2);
  });
});
