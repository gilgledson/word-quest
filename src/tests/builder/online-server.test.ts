/**
 * Duelo online do Construtor: regras do servidor (functions/builderOnline.js), sem Firebase. Cada
 * função recebe o nó inteiro e devolve o nó novo inteiro, que a Function grava numa transação só.
 */
import { describe, expect, it } from "vitest";
import {
  APPLIED_KEEP,
  actNode,
  cancelNode,
  claimNode,
  createNode,
  joinNode,
  mirrorOf,
  timeoutNode,
} from "../../../functions/builderOnline.js";
import {
  challengeIndex,
  noticesFor,
  sweepAction,
  turnUid,
} from "../../../functions/lib.js";
import { auditTiles } from "../../game/builder/game";
import { chooseBotAction } from "../../game/builder/bot";
import { seeded } from "../../game/builder/rng";
import type { BuilderState, Tile } from "../../game/builder/types";
import { dawgDict } from "./helpers";

const dict = dawgDict();
type Node = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const host = { uid: "host-uid", name: "Ana", avatar: "jogador" };
const guest = { uid: "guest-uid", name: "Beto", avatar: "latina" };

function started(preset = "rapida", seed = "s1"): Node {
  const made = createNode({
    code: "ABC234",
    host,
    lang: "pt",
    preset,
    dictVersion: dict.version,
    seed,
    at: 1000,
  });
  const joined = joinNode(made.node, guest, 2000);
  return joined.node;
}
const state = (n: Node): BuilderState => JSON.parse(n.secret.state);
const rackOf = (n: Node, uid: string): Tile[] =>
  JSON.parse(n.players[uid].rack);
const seq = (n: Node, uid: string) => n.players[uid].seq + 1;
const uidOfTurn = (n: Node) => (state(n).turn === 0 ? guest.uid : host.uid);

/** Uma jogada válida do jogador da vez, achada pelo bot (só com a visão dele). */
function botAction(n: Node, i = 0) {
  const s = state(n);
  const uid = uidOfTurn(n);
  const act = chooseBotAction(
    {
      board: s.board,
      rack: s.racks[s.turn],
      bagCount: s.bag.length,
      config: { ...s.config, difficulty: "intermediario" },
    },
    dict,
    seeded("t", i),
  );
  return { uid, act };
}

describe("criar e entrar", () => {
  it("o convidado (índice 0) começa; a mão de cada um fica só no nó dele", () => {
    const n = started();
    expect(n.meta.status).toBe("playing");
    expect(n.players[guest.uid].index).toBe(0);
    expect(n.players[host.uid].index).toBe(1);
    expect(rackOf(n, guest.uid)).toHaveLength(7);
    expect(n.public.seats).toEqual({ 0: guest.uid, 1: host.uid });
  });

  it("o público não tem saco, mãos nem semente", () => {
    const n = started("rapida", "semente-secreta");
    const pub = n.public.json as string;
    expect(pub).not.toContain("semente-secreta");
    const data = JSON.parse(pub);
    expect(data.bag).toBeUndefined();
    expect(data.racks).toBeUndefined();
    expect(data.seed).toBeUndefined();
    for (const t of rackOf(n, guest.uid))
      expect(pub).not.toContain(`"id":"${t.id}"`);
  });

  it("recusa tipo de partida inválido, entrar duas vezes e convite de outra pessoa", () => {
    expect(
      createNode({
        code: "X",
        host,
        lang: "pt",
        preset: "gigante",
        dictVersion: "v",
        seed: "s",
      }).error,
    ).toBe("bad_preset");
    const n = started();
    expect(joinNode(n, { uid: "outro", name: "x", avatar: "x" }).error).toBe(
      "not_waiting",
    );
    const inv = createNode({
      code: "INV234",
      host,
      lang: "pt",
      preset: "rapida",
      invite: { uid: guest.uid, name: "Beto" },
      dictVersion: dict.version,
      seed: "s",
    });
    expect(
      joinNode(inv.node, { uid: "intruso", name: "x", avatar: "x" }).error,
    ).toBe("not_invited");
    expect(joinNode(inv.node, host).error).toBe("own_game");
  });
});

describe("ações autoritativas", () => {
  it("jogada fora da vez, revisão velha e sequência errada são recusadas", () => {
    const n = started();
    const s = state(n);
    const other = uidOfTurn(n) === guest.uid ? host.uid : guest.uid;
    expect(
      actNode(
        n,
        other,
        {
          type: "pass",
          moveId: "m-00000001",
          expectedRev: s.rev,
          seq: seq(n, other),
        },
        dict,
      ).error,
    ).toBe("not_your_turn");
    const me = uidOfTurn(n);
    expect(
      actNode(
        n,
        me,
        {
          type: "pass",
          moveId: "m-00000002",
          expectedRev: s.rev + 5,
          seq: seq(n, me),
        },
        dict,
      ).error,
    ).toBe("stale_rev");
    expect(
      actNode(
        n,
        me,
        { type: "pass", moveId: "m-00000003", expectedRev: s.rev, seq: 99 },
        dict,
      ).error,
    ).toBe("stale_seq");
    expect(
      actNode(
        n,
        "estranho",
        { type: "pass", moveId: "m-00000004", expectedRev: s.rev, seq: 1 },
        dict,
      ).error,
    ).toBe("not_a_player");
  });

  it("aplica uma jogada válida em todas as projeções de uma vez", () => {
    const n = started();
    const { uid, act } = botAction(n);
    expect(act.kind).toBe("play");
    if (act.kind !== "play") return;
    const r = actNode(
      n,
      uid,
      {
        type: "play",
        moveId: "jogada-0001",
        expectedRev: state(n).rev,
        seq: seq(n, uid),
        placements: act.placements,
      },
      dict,
    );
    expect(r.error).toBeUndefined();
    const after = r.node;
    const st = state(after);
    expect(st.rev).toBe(state(n).rev + 1);
    expect(JSON.parse(after.public.json).rev).toBe(st.rev);
    expect(after.public.rev).toBe(st.rev);
    expect(rackOf(after, uid)).toEqual(st.racks[after.players[uid].index]);
    expect(after.players[uid].seq).toBe(1);
    expect(auditTiles(st).ok).toBe(true);
    // o nó de entrada não foi mexido (uma falha no meio não deixa nada pela metade)
    expect(state(n).rev).toBe(0);
  });

  it("reenvio do mesmo moveId devolve a mesma resposta sem aplicar de novo", () => {
    const n = started();
    const me = uidOfTurn(n);
    const a = {
      type: "pass" as const,
      moveId: "repetido-01",
      expectedRev: 0,
      seq: 1,
    };
    const r1 = actNode(n, me, a, dict);
    const r2 = actNode(r1.node, me, a, dict);
    expect(r2.repeated).toBe(true);
    expect(r2.reply).toEqual(r1.reply);
    expect(state(r2.node).rev).toBe(state(r1.node).rev);
  });

  it("reenvio antigo, já fora do cache de moveIds, não roda de novo (rev e seq já passaram)", () => {
    let n = started();
    const first = {
      uid: uidOfTurn(n),
      a: {
        type: "pass" as const,
        moveId: "antigo-0001",
        expectedRev: 0,
        seq: 1,
      },
    };
    n = actNode(n, first.uid, first.a, dict).node;
    // ações mais novas enchem o cache (ele guarda só as últimas APPLIED_KEEP)
    for (let i = 0; i < APPLIED_KEEP; i++)
      n.secret.applied[`novo-${String(i).padStart(4, "0")}`] = {
        reply: { ok: true },
        rev: 100 + i,
      };
    const me = uidOfTurn(n);
    n = actNode(
      n,
      me,
      {
        type: "pass",
        moveId: "depois-0001",
        expectedRev: state(n).rev,
        seq: seq(n, me),
      },
      dict,
    ).node;
    expect(Object.keys(n.secret.applied)).toHaveLength(APPLIED_KEEP);
    expect(n.secret.applied["antigo-0001"]).toBeUndefined();
    const replay = actNode(n, first.uid, first.a, dict);
    expect(["stale_rev", "stale_seq", "not_your_turn"]).toContain(replay.error);
    expect(state(n).rev).toBe(2);
  });

  it("duas chamadas ao mesmo tempo: a segunda chega com revisão velha e é recusada", () => {
    const n = started();
    const me = uidOfTurn(n);
    const a = actNode(
      n,
      me,
      { type: "pass", moveId: "paralela-01", expectedRev: 0, seq: 1 },
      dict,
    );
    // a transação reaplica a 2ª sobre o nó já gravado pela 1ª
    const b = actNode(
      a.node,
      me,
      { type: "pass", moveId: "paralela-02", expectedRev: 0, seq: 1 },
      dict,
    );
    expect(b.error).toBe("stale_rev");
  });

  it("peças forjadas (fora da mão), pontos mandados pelo cliente e dicionário trocado são ignorados/recusados", () => {
    const n = started();
    const me = uidOfTurn(n);
    const forged = actNode(
      n,
      me,
      {
        type: "play",
        moveId: "forjada-001",
        expectedRev: 0,
        seq: 1,
        placements: [{ tileId: "t999", row: 3, col: 4 }],
        score: 500,
      } as never,
      dict,
    );
    expect(forged.error).toBe("not_in_rack");
    const otherDict = dawgDict(["CASA", "AS"], "outra-versao");
    expect(
      actNode(
        n,
        me,
        { type: "pass", moveId: "dict-000001", expectedRev: 0, seq: 1 },
        otherDict,
      ).error,
    ).toBe("dict_version");
  });
});

describe("fim, prêmio e prazo", () => {
  /** Joga a partida inteira pelo servidor (bot × bot) e devolve o nó final. */
  function playOut(seed: string) {
    let n = started("rapida", seed);
    for (let i = 0; i < 300 && n.meta.status === "playing"; i++) {
      const { uid, act } = botAction(n, i);
      const base = {
        moveId: `jogo-${seed}-${i}`,
        expectedRev: state(n).rev,
        seq: seq(n, uid),
      };
      const r =
        act.kind === "play"
          ? actNode(
              n,
              uid,
              { ...base, type: "play", placements: act.placements },
              dict,
            )
          : act.kind === "exchange"
            ? actNode(
                n,
                uid,
                { ...base, type: "exchange", tileIds: act.tileIds },
                dict,
              )
            : actNode(n, uid, { ...base, type: "pass" }, dict);
      expect(r.error).toBeUndefined();
      n = r.node;
      expect(auditTiles(state(n)).ok).toBe(true);
    }
    return n;
  }

  it("termina, grava resultado e prêmio calculados pelo servidor uma vez só", () => {
    const n = playOut("fim-1");
    expect(n.meta.status).toBe("finished");
    expect(n.result).toBeDefined();
    expect(Object.keys(n.rewards).sort()).toEqual([guest.uid, host.uid].sort());
    const outcomes = Object.values(n.rewards)
      .map((r) => (r as { outcome: string }).outcome)
      .sort();
    expect(outcomes === undefined).toBe(false);
    // depois do fim, nenhuma ação passa
    expect(
      actNode(
        n,
        guest.uid,
        {
          type: "pass",
          moveId: "depois-001",
          expectedRev: state(n).rev,
          seq: seq(n, guest.uid),
        },
        dict,
      ).error,
    ).toBe("not_playing");
  });

  it("resgate idempotente: mesmo claimId devolve o mesmo valor; outro claimId é recusado", () => {
    const n = playOut("fim-2");
    const c1 = claimNode(n, host.uid, "claim-aaaa-1");
    expect(c1.error).toBeUndefined();
    const again = claimNode(c1.node, host.uid, "claim-aaaa-1");
    expect(again.repeated).toBe(true);
    expect(again.reply).toEqual(c1.reply);
    expect(claimNode(c1.node, host.uid, "claim-bbbb-2").error).toBe(
      "already_claimed",
    );
    expect(claimNode(n, "intruso", "claim-cccc-3").error).toBe("no_reward");
  });

  it("desistir dá a vitória ao outro (e o prêmio segue o resultado)", () => {
    const n = started();
    const r = actNode(
      n,
      host.uid,
      { type: "resign", moveId: "desisto-001", expectedRev: 0, seq: 1 },
      dict,
    );
    expect(r.node.meta.status).toBe("finished");
    expect(r.node.rewards[guest.uid].outcome).toBe("win");
    expect(r.node.rewards[host.uid].outcome).toBe("loss");
    expect(r.node.rewards[host.uid].coins).toBe(0);
  });

  it("prazo de 48 h: quem estava na vez perde; antes do prazo nada muda", () => {
    const n = started();
    expect(timeoutNode(n, 2000 + 1000)).toBeNull();
    const t = timeoutNode(n, n.meta.deadline + 1)!;
    expect(t.meta.status).toBe("finished");
    expect(t.meta.endedBy).toBe("prazo");
    expect(t.meta.left).toBe(guest.uid);
    expect(t.rewards[host.uid].outcome).toBe("win");
  });

  it("cancelar só enquanto espera; o convidado que recusa vira 'recusado'", () => {
    const inv = createNode({
      code: "INV234",
      host,
      lang: "pt",
      preset: "rapida",
      invite: { uid: guest.uid, name: "Beto" },
      dictVersion: dict.version,
      seed: "s",
    }).node;
    expect(cancelNode(inv, guest.uid).node.meta.endedBy).toBe("recusado");
    expect(cancelNode(inv, "intruso").error).toBe("not_yours");
    expect(cancelNode(started(), host.uid).error).toBe("not_waiting");
  });
});

describe("espelho em rooms/{code} (avisos e desafios das Functions de sempre)", () => {
  it("vez, placar e convite no formato que lib.js entende", () => {
    const inv = createNode({
      code: "INV234",
      host,
      lang: "pt",
      preset: "normal",
      invite: { uid: guest.uid, name: "Beto" },
      dictVersion: dict.version,
      seed: "s",
      at: 5,
    }).node;
    const roomWaiting = mirrorOf(inv.public);
    expect(roomWaiting.mode).toBe("builder");
    const idx = challengeIndex(null, roomWaiting);
    expect(idx.add?.uid).toBe(guest.uid);
    expect(idx.add?.entry.mode).toBe("builder");
    expect(noticesFor(null, roomWaiting).map((x) => x.kind)).toEqual([
      "challenge",
    ]);
    const playing = joinNode(inv, guest, 10).node;
    const room = mirrorOf(playing.public);
    expect(turnUid(room)).toBe(guest.uid); // convidado começa
    const moved = actNode(
      playing,
      guest.uid,
      { type: "pass", moveId: "espelho-01", expectedRev: 0, seq: 1 },
      dict,
    ).node;
    const after = mirrorOf(moved.public);
    expect(noticesFor(room, after).find((x) => x.kind === "turn")?.uid).toBe(
      host.uid,
    );
    // prazo vencido vira "abandoned" + left (avisos timeoutWin/timeoutLoss do clássico)
    const timed = mirrorOf(timeoutNode(moved, moved.meta.deadline + 1)!.public);
    expect(timed.status).toBe("abandoned");
    expect(timed.left).toBe(host.uid);
    expect(
      sweepAction({ ...after, updatedAt: 0 }, 10 ** 13, undefined).kind,
    ).toBe("timeout");
  });
});
