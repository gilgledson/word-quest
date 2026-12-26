/**
 * Duelo online do Construtor de Palavras: regras do servidor, puras (sem Firebase), usadas pelas
 * Functions de index.js e testadas em src/tests/builder/online-server.test.ts.
 *
 * Um nó autoritativo por partida, `builderGames/{code}`, sempre escrito numa ÚNICA transação:
 *   public   { json, rev, status, seats{0,1} }   o que os dois jogadores veem (sem saco nem mãos)
 *   players  { <uid>: { rack (json), seq, index } } a mão de cada um (só o dono lê)
 *   secret   { state (json), applied{moveId: reply} } estado completo, semente e respostas (ninguém lê)
 *   result   { winner, scores, reason }               fim (ninguém lê; vai no public também)
 *   rewards  { <uid>: { coins, xp, outcome, claimId } } prêmio calculado aqui (resgate idempotente)
 *   meta     { code, lang, preset, host, guest, invite, status, createdAt, updatedAt }
 * `rooms/{code}` recebe só um resumo derivado (mirrorOf) para push, desafios e "Minhas partidas".
 */
import {
  BUILDER_REWARDS,
  competitive,
  makeConfig,
  ONLINE_PRESETS,
} from "./builder/config.js";
import {
  createGame,
  exchange,
  pass,
  play,
  resign,
  toPublic,
} from "./builder/game.js";
import { nobodyCanPlay } from "./builder/endgame.js";

/** Idiomas com Construtor online (cada um precisa do seu dicionário em functions/dict). */
export const BUILDER_LANGS = ["pt", "es", "en", "fr"];

/** Tempo máximo da busca "ninguém tem jogada" no servidor (busca incompleta nunca encerra). */
export const NO_MOVES_BUDGET_MS = 1500;

/** Quantas respostas de ações ficam guardadas para reenvios (os mais antigos caem fora). */
export const APPLIED_KEEP = 20;
/** Busca: entrada no lobby mais velha que isto é ignorada. */
export const LOBBY_FRESH_MS = 60_000;
/** Prazo de cada vez (igual ao duelo clássico). */
export const BUILDER_TURN_MS = 48 * 60 * 60 * 1000;

const now = () => Date.now();
const fail = (error) => ({ error });
const cleanSeat = (s) =>
  s && {
    uid: String(s.uid),
    name: String(s.name ?? "").slice(0, 30),
    avatar: String(s.avatar ?? "jogador").slice(0, 40),
    ...(s.frame ? { frame: String(s.frame).slice(0, 40) } : {}),
  };

export function isPreset(p) {
  return ONLINE_PRESETS.includes(p);
}

/** Config da partida online: competitiva (sem ajuda e sem itens), sem relógio de 60 s (vale o prazo de 48 h). */
export function onlineConfig(lang, preset) {
  return competitive(makeConfig(preset, { lang, turnSeconds: null }));
}

/** Partida nova, esperando o 2º jogador. O anfitrião será o índice 1 (o convidado começa). */
export function createNode({
  code,
  host,
  lang,
  preset,
  invite,
  dictVersion,
  seed,
  at = now(),
}) {
  if (!BUILDER_LANGS.includes(lang)) return fail("bad_lang");
  if (!isPreset(preset)) return fail("bad_preset");
  const state = createGame(onlineConfig(lang, preset), seed, dictVersion);
  const meta = {
    code,
    mode: "builder",
    lang,
    preset,
    host: cleanSeat(host),
    status: "waiting",
    createdAt: at,
    updatedAt: at,
    ...(invite?.uid
      ? {
          invite: {
            uid: String(invite.uid),
            name: String(invite.name ?? "").slice(0, 30),
          },
        }
      : {}),
  };
  return {
    node: {
      meta,
      secret: { state: JSON.stringify(state), applied: {} },
      players: {
        [host.uid]: { rack: JSON.stringify(state.racks[1]), seq: 0, index: 1 },
      },
      public: {
        json: JSON.stringify({ ...toPublic(state), meta }),
        rev: state.rev,
        status: "waiting",
        seats: { 1: host.uid },
      },
    },
  };
}

/** O 2º jogador entra (só enquanto espera; com convite, só o convidado). */
export function joinNode(node, guest, at = now()) {
  if (!node?.meta) return fail("missing");
  const meta = node.meta;
  if (meta.status !== "waiting") return fail("not_waiting");
  if (meta.host.uid === guest.uid) return fail("own_game");
  if (meta.invite && meta.invite.uid !== guest.uid) return fail("not_invited");
  const state = JSON.parse(node.secret.state);
  const nextMeta = {
    ...meta,
    guest: cleanSeat(guest),
    status: "playing",
    updatedAt: at,
    deadline: at + BUILDER_TURN_MS,
  };
  return {
    node: {
      ...node,
      meta: nextMeta,
      players: {
        ...node.players,
        [guest.uid]: { rack: JSON.stringify(state.racks[0]), seq: 0, index: 0 },
      },
      public: publicOf(state, nextMeta),
    },
    reply: { ok: true, index: 0 },
  };
}

function publicOf(state, meta) {
  const seats = { 0: meta.guest?.uid ?? null, 1: meta.host.uid };
  return {
    json: JSON.stringify({ ...toPublic(state), meta }),
    rev: state.rev,
    status: meta.status,
    seats,
  };
}

/** Recompensas do servidor (o cliente nunca define valores). */
export function rewardsFor(state, meta) {
  const out = {};
  const xpWin = BUILDER_REWARDS.online.xp[meta.preset] ?? 0;
  for (const [i, uid] of [
    [0, meta.guest?.uid],
    [1, meta.host.uid],
  ]) {
    if (!uid) continue;
    const outcome =
      state.winner === -1 ? "draw" : state.winner === i ? "win" : "loss";
    const xp =
      outcome === "win"
        ? xpWin
        : outcome === "draw"
          ? Math.round(xpWin * BUILDER_REWARDS.online.xpDraw)
          : Math.round(xpWin * BUILDER_REWARDS.online.xpLoss);
    out[uid] = {
      coins: BUILDER_REWARDS.online.coins[outcome],
      xp,
      outcome,
      claimId: null,
    };
  }
  return out;
}

/**
 * Uma ação do jogador `uid`: confere a vez, a revisão esperada e a sequência (anti-reenvio), aplica
 * no motor com o dicionário da partida e devolve o nó novo inteiro. Um `moveId` já aplicado devolve
 * a mesma resposta, sem aplicar de novo.
 */
export function actNode(node, uid, action, dict, at = now()) {
  if (!node?.meta) return fail("missing");
  const applied = node.secret.applied ?? {};
  if (action.moveId && applied[action.moveId])
    return { node, reply: applied[action.moveId].reply, repeated: true };
  const meta = node.meta;
  if (meta.status !== "playing") return fail("not_playing");
  const me = node.players?.[uid];
  if (!me) return fail("not_a_player");
  if (
    typeof action.moveId !== "string" ||
    action.moveId.length < 8 ||
    action.moveId.length > 64
  )
    return fail("bad_move_id");
  const state = JSON.parse(node.secret.state);
  if (action.expectedRev !== state.rev) return fail("stale_rev");
  if (action.seq !== (me.seq ?? 0) + 1) return fail("stale_seq");
  if (dict && dict.version !== state.dictVersion) return fail("dict_version");
  const p = me.index;
  // Fim antecipado decidido AQUI (o cliente nunca declara): bloqueio estrutural a cada ação e, com o
  // saco vazio, a busca de jogadas nas mãos (que só o servidor conhece).
  const endOpts = dict
    ? { dict, nobodyCanPlay: (s) => nobodyCanPlay(s, dict, NO_MOVES_BUDGET_MS) }
    : {};
  let r;
  if (action.type === "play")
    r = play(state, p, sanitizePlacements(action.placements), dict, endOpts);
  else if (action.type === "pass") r = pass(state, p, endOpts);
  else if (action.type === "exchange")
    r = exchange(
      state,
      p,
      Array.isArray(action.tileIds) ? action.tileIds.map(String) : [],
      endOpts,
    );
  else if (action.type === "resign") r = resign(state, p);
  else return fail("bad_action");
  if (!r.ok) return fail(r.error);
  return finishAction(node, r.state, {
    uid,
    moveId: action.moveId,
    at,
    seqOf: uid,
  });
}

function sanitizePlacements(list) {
  if (!Array.isArray(list) || list.length > 15) return [];
  return list.map((x) => ({
    tileId: String(x?.tileId ?? ""),
    row: Number(x?.row),
    col: Number(x?.col),
  }));
}

/** Grava o estado novo em todas as projeções de uma vez (e o resultado/prêmio, se acabou). */
function finishAction(node, state, { uid, moveId, at, seqOf, endedBy, left }) {
  const meta = {
    ...node.meta,
    status: state.status === "finished" ? "finished" : "playing",
    updatedAt: at,
    deadline: state.status === "finished" ? null : at + BUILDER_TURN_MS,
    ...(endedBy ? { endedBy } : {}),
    ...(left ? { left } : {}),
  };
  const players = {};
  for (const [id, pl] of Object.entries(node.players))
    players[id] = {
      ...pl,
      rack: JSON.stringify(state.racks[pl.index]),
      seq: id === seqOf ? (pl.seq ?? 0) + 1 : (pl.seq ?? 0),
    };
  const reply = { ok: true, rev: state.rev, status: meta.status };
  const applied = { ...(node.secret.applied ?? {}) };
  if (moveId) {
    // ordem pela revisão (sempre crescente): os mais antigos saem primeiro
    applied[moveId] = { reply, rev: state.rev };
    const keys = Object.keys(applied).sort(
      (a, b) => applied[a].rev - applied[b].rev,
    );
    for (const k of keys.slice(0, Math.max(0, keys.length - APPLIED_KEEP)))
      delete applied[k];
  }
  const out = {
    ...node,
    meta,
    players,
    secret: { ...node.secret, state: JSON.stringify(state), applied },
    public: publicOf(state, meta),
  };
  if (state.status === "finished" && !node.result) {
    out.result = {
      winner: state.winner,
      scores: state.scores,
      reason: state.endReason,
      at,
    };
    out.rewards = rewardsFor(state, meta);
  }
  return { node: out, reply, uid };
}

/** Prazo de 48 h vencido: quem estava na vez perde (como no duelo clássico). */
export function timeoutNode(node, at = now()) {
  if (
    node?.meta?.status !== "playing" ||
    !node.meta.deadline ||
    at < node.meta.deadline
  )
    return null;
  const state = JSON.parse(node.secret.state);
  const r = resign(state, state.turn, "timeout");
  if (!r.ok) return null;
  const loser = Object.entries(node.players).find(
    ([, pl]) => pl.index === state.turn,
  )?.[0];
  return finishAction(node, r.state, {
    at,
    endedBy: "prazo",
    seqOf: null,
    left: loser,
  }).node;
}

/** `uid` sai de uma partida em jogo fora da vez dele (conta excluída): o rival vence. */
export function resignNode(node, uid, at = now()) {
  if (node?.meta?.status !== "playing") return fail("not_playing");
  const me = node.players?.[uid];
  if (!me) return fail("not_a_player");
  const r = resign(JSON.parse(node.secret.state), me.index);
  if (!r.ok) return fail(r.error);
  return finishAction(node, r.state, { uid, at, seqOf: null });
}

/** Cancela a partida que ainda espera o 2º jogador (o anfitrião desistiu da busca/convite). */
export function cancelNode(node, uid, at = now()) {
  if (!node?.meta) return fail("missing");
  if (node.meta.status !== "waiting") return fail("not_waiting");
  if (node.meta.host.uid !== uid && node.meta.invite?.uid !== uid)
    return fail("not_yours");
  const meta = {
    ...node.meta,
    status: "abandoned",
    endedBy: node.meta.host.uid === uid ? "cancelado" : "recusado",
    updatedAt: at,
  };
  const data = JSON.parse(node.public.json);
  return {
    node: {
      ...node,
      meta,
      public: {
        ...node.public,
        status: "abandoned",
        json: JSON.stringify({ ...data, meta }),
      },
    },
    reply: { ok: true },
  };
}

/**
 * Resgate do prêmio: marca `claimId` uma vez. O mesmo claimId repetido devolve os mesmos valores
 * (o aparelho pode ter caído no meio); outro claimId é recusado (já foi pago).
 */
export function claimNode(node, uid, claimId) {
  const reward = node?.rewards?.[uid];
  if (!reward) return fail("no_reward");
  if (typeof claimId !== "string" || claimId.length < 8)
    return fail("bad_claim");
  if (reward.claimId && reward.claimId !== claimId)
    return fail("already_claimed");
  const reply = {
    ok: true,
    coins: reward.coins,
    xp: reward.xp,
    outcome: reward.outcome,
  };
  if (reward.claimId === claimId) return { node, reply, repeated: true };
  return {
    node: {
      ...node,
      rewards: { ...node.rewards, [uid]: { ...reward, claimId } },
    },
    reply,
  };
}

/**
 * Resumo em `rooms/{code}` no formato que as Functions do duelo já entendem: vez (versus.turn p =
 * anfitrião), placar (p = anfitrião, ai = convidado), convite e prazo. Feito só com o que é público
 * (`public.json`), por um gatilho idempotente: não é fonte da verdade.
 */
export function mirrorOf(pub) {
  const data = JSON.parse(pub.json);
  const meta = data.meta;
  const hostIndex = 1;
  return {
    code: meta.code,
    mode: "builder",
    preset: meta.preset,
    puzzleId: `builder:${meta.preset}`,
    lang: meta.lang,
    host: meta.host,
    ...(meta.guest ? { guest: meta.guest } : {}),
    ...(meta.invite ? { invite: meta.invite } : {}),
    // prazo vencido vira "abandoned" + left, como no clássico (avisos timeoutWin/timeoutLoss)
    status:
      meta.endedBy === "prazo" || meta.status === "abandoned"
        ? "abandoned"
        : meta.status,
    rev: data.rev,
    state: JSON.stringify({
      mode: "builder",
      versus: { turn: data.turn === hostIndex ? "p" : "ai" },
      scores: { p: data.scores[hostIndex] ?? 0, ai: data.scores[0] ?? 0 },
    }),
    rules: { turnSeconds: 0, bet: 0 },
    source: meta.invite ? "codigo" : "busca",
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    ...(meta.endedBy ? { endedBy: meta.endedBy } : {}),
    ...(meta.left ? { left: meta.left } : {}),
  };
}
