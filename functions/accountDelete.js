/**
 * Excluir a conta pelo app (Perfil → Conta → Excluir conta). Testado em
 * src/tests/excluir-conta-servidor.test.ts; usado pela Function `deleteAccount` (index.js).
 *
 * - O que é só do jogador é apagado (perfil, progresso, cópias, avisos, liga, ranking, temas, sugestões).
 * - Nas listas de outros jogadores ele some (amigos, pedidos e presentes ainda não abertos).
 * - Partida contra outra pessoa não é apagada, porque também é dela: a que está em jogo termina com
 *   vitória da outra, e o nome, o rosto e as mensagens de quem saiu são trocados por "Jogador excluído".
 * - Ficam os comprovantes de compra (`coinPurchases`, `premiumPurchases`): produto, pedido e o uid,
 *   que deixa de apontar para alguém.
 */
import { cancelNode, resignNode } from "./builderOnline.js";
import { DAILY_KEEP_DAYS, DAILY_LANGS, utcDate } from "./dailyRank.js";
import { previousWeek, weekOf } from "./league.js";
import { ROOM_DECLINED } from "./lib.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Semanas da liga que podem estar no banco (as 3 guardadas, a atual e folga para o fechamento). */
const WEEKS = 8;
/** Nome que fica no lugar do jogador nas partidas dos outros, no idioma da partida. */
const GONE_NAME = {
  pt: "Jogador excluído",
  en: "Deleted player",
  es: "Jugador eliminado",
  fr: "Joueur supprimé",
};
export const goneName = (lang) => GONE_NAME[lang] ?? GONE_NAME.pt;

/** Tudo o que fica direto no uid do jogador. */
export const ownPaths = (uid) =>
  [
    "profiles",
    "push",
    "progress",
    "backups",
    "friends",
    "friendRequests",
    "challenges",
    "gifts",
    "teamMessages",
    "leagueState",
    "feedback",
    "blocks",
    "reports",
    "temaIA/notas",
    "temaIA/denuncias",
    "temaIA/uso",
    "challengeCount",
    "friendRequestCount",
    "giftNoticeCount",
    "leaguePassedCount",
  ].map((node) => `${node}/${uid}`);

const goneSeat = (uid, lang) => ({
  uid,
  name: goneName(lang),
  avatar: "jogador",
});
/** Troca nome, rosto e moldura de `uid` onde ele aparece (criador, convidado ou desafiado). */
function hideSeats(it, uid) {
  const out = { ...it };
  for (const seat of ["host", "guest"])
    if (it[seat]?.uid === uid) out[seat] = goneSeat(uid, it.lang);
  if (it.invite?.uid === uid) out.invite = { uid, name: goneName(it.lang) };
  return out;
}
const isIn = (it, uid) =>
  [it.host, it.guest, it.invite].some((seat) => seat?.uid === uid);

/**
 * O que fica de `rooms/{código}` sem o jogador: `null` apaga (ninguém mais entrou nela) e
 * `undefined` não mexe (ele não está nela). A sala do Construtor é só um resumo: aqui muda o nome,
 * e quem encerra a partida é `gameWithout`.
 */
export function roomWithout(room, uid, at) {
  if (!room) return null;
  if (!isIn(room, uid)) return undefined;
  if (room.host?.uid === uid && !room.guest) return null;
  const { chat, online, ...rest } = room;
  const others = (map) =>
    Object.fromEntries(Object.entries(map ?? {}).filter(([k]) => k !== uid));
  const out = {
    ...hideSeats(rest, uid),
    ...(chat ? { chat: others(chat) } : {}),
    ...(online ? { online: others(online) } : {}),
  };
  if (room.mode === "builder") return out;
  if (room.status === "playing")
    return {
      ...out,
      status: "abandoned",
      left: uid,
      endedBy: uid,
      updatedAt: at,
    };
  if (room.status === "waiting")
    return {
      ...out,
      status: "abandoned",
      endedBy: ROOM_DECLINED,
      updatedAt: at,
    };
  return out;
}

/** O mesmo para a partida do Construtor (`builderGames/{código}`), que é quem manda na sala dela. */
export function gameWithout(node, uid, at) {
  if (!node?.meta) return null;
  if (!isIn(node.meta, uid)) return undefined;
  if (node.meta.host?.uid === uid && !node.meta.guest) return null;
  const ended =
    node.meta.status === "playing"
      ? resignNode(node, uid, at)
      : node.meta.status === "waiting"
        ? cancelNode(node, uid, at)
        : { node };
  const next = ended.node ?? node;
  const data = JSON.parse(next.public.json);
  return {
    ...next,
    meta: hideSeats(next.meta, uid),
    public: {
      ...next.public,
      json: JSON.stringify({ ...data, meta: hideSeats(data.meta, uid) }),
    },
  };
}

/** Chaves `{para}/{id}` de `node` que `from` mandou. */
function sentBy(node, from) {
  const out = [];
  for (const [to, list] of Object.entries(node ?? {}))
    for (const [id, item] of Object.entries(list ?? {}))
      if (item?.from === from) out.push(`${to}/${id}`);
  return out;
}

/** Aplica `fn` numa transação; `undefined` não muda nada e `null` apaga. */
const change = (ref, fn) =>
  // A 1ª chamada costuma vir com null (sem cache): devolver null repete com o valor do servidor.
  ref.transaction((current) => (current === null ? null : fn(current)));

/** Tira o jogador das partidas dele. Devolve quantas eram. */
async function leaveMatches(db, uid, now) {
  const found = await Promise.all(
    ["host/uid", "guest/uid", "invite/uid"].map((path) =>
      db.ref("rooms").orderByChild(path).equalTo(uid).get(),
    ),
  );
  const rooms = Object.assign({}, ...found.map((snap) => snap.val() ?? {}));
  for (const [code, room] of Object.entries(rooms)) {
    if (room.mode === "builder")
      await change(db.ref(`builderGames/${code}`), (node) =>
        gameWithout(node, uid, now),
      );
    await change(db.ref(`rooms/${code}`), (r) => roomWithout(r, uid, now));
  }
  return Object.keys(rooms).length;
}

/** Caminhos a apagar que dependem do que está no banco. */
async function foundPaths(db, uid, now) {
  const paths = [];
  const value = async (path) => (await db.ref(path).get()).val();

  const [
    friends,
    requests,
    gifts,
    blocks,
    reports,
    lobby,
    lobbyWait,
    builderLobby,
  ] = await Promise.all(
    [
      `friends/${uid}`,
      "friendRequests",
      "gifts",
      "blocks",
      "reports",
      "lobby",
      "lobbyWait",
      "builderLobby",
    ].map(value),
  );
  for (const other of Object.keys(friends ?? {}))
    paths.push(`friends/${other}/${uid}`);
  for (const [to, list] of Object.entries(requests ?? {}))
    if (list?.[uid]) paths.push(`friendRequests/${to}/${uid}`);
  for (const key of sentBy(gifts, uid)) paths.push(`gifts/${key}`);
  // Onde outros o bloquearam e o que ele denunciou.
  for (const [node, all] of Object.entries({ blocks, reports }))
    for (const [owner, list] of Object.entries(all ?? {}))
      if (list?.[uid]) paths.push(`${node}/${owner}/${uid}`);
  for (const [name, node] of Object.entries({
    lobby,
    lobbyWait,
    builderLobby,
  }))
    for (const [lang, list] of Object.entries(node ?? {}))
      for (const [key, entry] of Object.entries(list ?? {}))
        if (entry?.uid === uid) paths.push(`${name}/${lang}/${key}`);

  for (const node of ["playLinks", "temaIA/log"]) {
    const snap = await db.ref(node).orderByChild("uid").equalTo(uid).get();
    for (const key of Object.keys(snap.val() ?? {}))
      paths.push(`${node}/${key}`);
  }

  const weeks = [weekOf(now)];
  while (weeks.length < WEEKS) weeks.push(previousWeek(weeks.at(-1)));
  await Promise.all(
    weeks.map(async (week) => {
      const seat = await value(`leagueSeat/${week}/${uid}`);
      if (!seat) return;
      paths.push(
        `leagueSeat/${week}/${uid}`,
        `leagues/${week}/${seat.tier}/${seat.group}/${uid}`,
      );
    }),
  );

  // Ranking do desafio diário: os dias guardados e o de amanhã (fusos à frente).
  const days = [];
  for (let d = -1; d <= DAILY_KEEP_DAYS + 3; d++)
    days.push(utcDate(now - d * DAY_MS));
  await Promise.all(
    DAILY_LANGS.flatMap((lang) =>
      days.map(async (date) => {
        const day = `${lang}/${date}`;
        paths.push(
          `dailyRun/${day}/${uid}`,
          `dailyRank/${day}/${uid}`,
          `dailyRankResult/${day}/${uid}`,
        );
        const podium = (await value(`dailyRankAudit/${day}`)) ?? {};
        for (const [key, row] of Object.entries(podium))
          if (row?.uid === uid) paths.push(`dailyRankAudit/${day}/${key}`);
      }),
    ),
  );
  return paths;
}

const erase = async (db, paths) => {
  for (let i = 0; i < paths.length; i += 500)
    await db
      .ref()
      .update(
        Object.fromEntries(paths.slice(i, i + 500).map((p) => [p, null])),
      );
};

/**
 * Apaga o jogador do banco e, por último, a conta (`removeUser`). Se algo falhar antes do fim, a
 * conta continua existindo e o jogador pode tentar de novo: repetir não estraga nada.
 */
export async function deletePlayer(db, uid, removeUser, now = Date.now()) {
  const matches = await leaveMatches(db, uid, now);
  await erase(db, [...(await foundPaths(db, uid, now)), ...ownPaths(uid)]);
  await removeUser();
  // O que o aparelho gravou enquanto isto rodava.
  await erase(db, ownPaths(uid));
  return { matches };
}
