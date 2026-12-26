/**
 * Notificações do duelo por turnos (Cloud Functions, plano Blaze):
 * - `roomNotices`: quando uma sala muda, avisa quem precisa (é sua vez, partida terminou, prazo);
 *   Também mantém os desafios diretos recebidos (`challenges/{uid}/{código}`), com limite de
 *   CHALLENGES_PER_DAY por jogador (passou disso, a sala é encerrada sem aviso);
 * - `friendRequestNotice` e `friendLink`: amizade (pedido com aviso e limite por dia; quem aceita
 *   grava o próprio lado e a Function grava o do outro, e o mesmo para desfazer);
 * - `giftNotice`: presente de um amigo (`gifts/{para}/{id}`) avisa quem recebeu, no máximo
 *   GIFT_NOTICES_PER_DAY avisos por quem envia por dia (o presente chega do mesmo jeito);
 * - `seasonGiftNotice`: presente do próprio jogo para todos (ex.: moldura de Natal). Dispara quando
 *   o dono grava `broadcasts/<id>` pelo Firebase CLI (o app não escreve lá) e avisa todo aparelho
 *   com notificação ligada, uma vez por id. O presente em si é aberto no app (SEASON_GIFT). Com
 *   `title`/`body` por idioma (e `route`), vira um aviso livre (ver broadcastMessage em lib.js).
 * - `turnSweep`: de hora em hora encerra partidas com o prazo de 48 h vencido (o aviso sai pela
 *   mudança da sala), encerra salas sem ninguém há 48 h e lembra quem está na vez a 12 h do fim.
 * Os tokens ficam em `push/<uid>/<chave>` ({ token, lang, at }), gravados pelo app (src/services/push.ts).
 *
 * Ligas semanais (docs/planos/ligas-semanais.md; regras puras em league.js):
 * - `leagueJoin`: põe o jogador num grupo da liga dele na semana (uma vez por semana);
 * - `leagueClose`: toda segunda 00:05 UTC fecha a semana anterior (quem sobe, quem desce, moedas);
 * - `leaguePassedNotice`: quando o XP de alguém sobe, avisa quem ele acabou de ultrapassar no grupo
 *   ("fulano passou você na liga!"), no máximo PASSED_NOTICES_PER_DAY avisos por jogador por dia.
 *
 * Ranking do desafio diário (regras puras em dailyRank.js):
 * - `dailyStart`: registra (uma vez por dia) quando a primeira partida do desafio começou;
 * - `dailyFinish`: confere o fim dessa partida e grava a linha do jogador no ranking do dia;
 * - `dailyRankClose`: às 03:05 UTC fecha o dia em português e às 12:05 UTC em inglês e espanhol
 *   (posições, moedas do pódio e um aviso para todo mundo que jogou).
 *
 * Conta ligada ao Play Games (account.js):
 * - `playLink`: confirma o jogador do Play Games pelo código de servidor e mantém um uid só por
 *   jogador, ficando a conta de maior progresso quando aparecem duas.
 *
 * Excluir a conta (accountDelete.js):
 * - `deleteAccount`: apaga os dados e a conta de quem chama; as partidas contra outras pessoas ficam
 *   com o nome trocado e, as que estavam em jogo, com vitória delas.
 *
 * Crie seu tema (temaIA.js):
 * - `temaIA`: pede à IA (OpenAI) a lista de palavras, nomes, pistas e dicas do tema que o jogador
 *   digitou e devolve só as entradas que servem no jogo; a grade é montada no aparelho. Guarda a lista
 *   por idioma e tema (`temaIA/cache`, chave sem acento nem plural, também pelo nome que a IA deu:
 *   o mesmo tema não chama a IA de novo; `pedidos` conta quantas vezes veio de lá). Cada lista nova
 *   precisa fechar GRADES_MIN tabuleiros por tamanho (senão pede mais palavras curtas). Limita TEMAS_POR_DIA
 *   temas por jogador e dia, do cache ou não (`temaIA/uso`), e registra cada pedido (`temaIA/log`).
 *   Exige App Check (Play Integrity no app, reCAPTCHA Enterprise na web): pedido sem token válido
 *   é recusado antes de rodar. As denúncias do
 *   jogador ficam em `temaIA/denuncias/{uid}` (gravadas pelo app).
 *
 * Pacotes de moedas pagos (iap.js):
 * - `coinPurchase`: confere a compra na API da Google Play e devolve as moedas do pacote; guarda o
 *   registro em `coinPurchases/{pedido}` (só o servidor lê e escreve).
 * - `premiumPurchase`: confere "Sem anúncios" ou a assinatura Plus e devolve o direito (até quando
 *   o Plus vale); guarda em `premiumPurchases/{pedido}` (só o servidor lê e escreve).
 */
import { setGlobalOptions } from "firebase-functions/v2";
import { onValueCreated, onValueWritten } from "firebase-functions/v2/database";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { defineSecret, defineString } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase, ServerValue } from "firebase-admin/database";
import { getMessaging } from "firebase-admin/messaging";
import {
  CHALLENGES_PER_DAY,
  FRIEND_REQUESTS_PER_DAY,
  pushLangOf,
  FRIENDS_ROUTE,
  GIFT_NOTICES_PER_DAY,
  GIFTS_ROUTE,
  LEAGUE_ROUTE,
  DAILY_RANK_ROUTE,
  ROOM_EXPIRED,
  ROOM_TIMEOUT,
  challengeIndex,
  friendLinkAction,
  broadcastMessage,
  teamMessageText,
  messageFor,
  apnsFor,
  imageFor,
  noticesFor,
  roomInfoOf,
  sweepAction,
} from "./lib.js";
import {
  closeWeekUpdates,
  groupName,
  leagueLangOf,
  nextSeat,
  openKey,
  passedBy,
  PASSED_NOTICES_PER_DAY,
  previousWeek,
  tierOf,
  weekOf,
} from "./league.js";
import {
  closeDay,
  dailyLangOf,
  DAILY_LANGS,
  dateOpen,
  datesToClose,
  finishProblem,
  markRunDone,
  podiumOf,
  rankDay,
  rankOf,
  rowLooks,
  rowsOf,
  staleDates,
} from "./dailyRank.js";
import { keepAccount, playLinkAction } from "./account.js";
import { deletePlayer } from "./accountDelete.js";
import crypto from "node:crypto";
import {
  BUILDER_LANGS,
  LOBBY_FRESH_MS,
  actNode,
  cancelNode,
  claimNode,
  createNode,
  isPreset,
  joinNode,
  mirrorOf,
  timeoutNode,
} from "./builderOnline.js";
import { currentVersion, dictionary } from "./builderDict.js";
import {
  NO_ADS_ID,
  PACK_COINS,
  PLUS_ID,
  noAdsValid,
  plusEntitlement,
  purchaseKey,
  purchaseValid,
} from "./iap.js";
import {
  APPLE_TOKEN_MAX,
  appleKey,
  applePackCoins,
  applePlus,
  appleTest,
  readApplePurchase,
} from "./appleIap.js";
import {
  CACHE_MS,
  MIN_ENTRADAS,
  TEMAS_POR_DIA,
  dayKey,
  langOf,
  limparTema,
  gerarTema,
  chaveTema,
  chavesTema,
  bancoDoTemaJev,
  JEV_URL,
} from "./temaIA.js";

setGlobalOptions({ region: "us-central1", maxInstances: 5 });
initializeApp();
const INSTANCE = "wordquest-online-default-rtdb";

/** Tokens que o FCM diz não existirem mais: são apagados. */
const GONE = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

async function send(notice) {
  const db = getDatabase();
  const snap = await db.ref(`push/${notice.uid}`).get();
  const entries = Object.entries(snap.val() ?? {}).filter(([, v]) => v?.token);
  if (!entries.length) return 0;
  let sent = 0;
  // Um envio por idioma (cada aparelho guarda o seu).
  const byLang = new Map();
  for (const [key, v] of entries) {
    const lang = pushLangOf(v.lang);
    byLang.set(lang, [...(byLang.get(lang) ?? []), { key, token: v.token }]);
  }
  for (const [lang, list] of byLang) {
    // Mensagem da equipe: texto livre, igual em todos os aparelhos do jogador.
    const { title, body } =
      notice.title && notice.body ? notice : messageFor(notice, lang);
    const res = await getMessaging().sendEachForMulticast({
      tokens: list.map((t) => t.token),
      notification: { title, body },
      data: {
        route: notice.route ?? `/online/${notice.code}`,
        kind: notice.kind,
        code: notice.code,
      },
      apns: apnsFor(notice.code),
      android: {
        priority: "high",
        collapseKey: notice.code,
        notification: {
          channelId: "duelo",
          icon: "ic_stat_wordquest",
          tag: notice.code,
          ...(imageFor(notice.kind) && { imageUrl: imageFor(notice.kind) }),
        },
      },
    });
    sent += res.successCount;
    await Promise.all(
      res.responses.map((r, i) =>
        !r.success && GONE.has(r.error?.code)
          ? db.ref(`push/${notice.uid}/${list[i].key}`).remove()
          : null,
      ),
    );
  }
  return sent;
}

export const roomNotices = onValueWritten(
  { ref: "/rooms/{code}", instance: INSTANCE },
  async (event) => {
    const before = event.data.before.val();
    const after = event.data.after.val();
    let notices = noticesFor(before, after);
    const db = getDatabase();
    // Resumo da sala para a lista e a conferência de prazos (não muda com chat nem presença).
    const info = roomInfoOf(after);
    if (JSON.stringify(info) !== JSON.stringify(roomInfoOf(before)))
      await db.ref(`roomInfo/${event.params.code}`).set(info);
    const index = challengeIndex(before, after);
    if (index.add) {
      // Limite de desafios por dia de quem desafia.
      const day = new Date().toISOString().slice(0, 10);
      const count = await db
        .ref(`challengeCount/${index.add.entry.from}/${day}`)
        .transaction((n) => (n ?? 0) + 1);
      // Duelo só entre jogadores do mesmo idioma (as pistas são no idioma da sala).
      const theirLang = (
        await db.ref(`profiles/${index.add.uid}/lang`).get()
      ).val();
      const otherLang = theirLang && theirLang !== (after.lang ?? "pt");
      if (otherLang || (count.snapshot.val() ?? 0) > CHALLENGES_PER_DAY) {
        logger.warn(otherLang ? "desafio em outro idioma" : "desafios demais", {
          from: index.add.entry.from,
        });
        await db.ref(`rooms/${after.code}`).update({
          status: "abandoned",
          endedBy: ROOM_EXPIRED,
          updatedAt: Date.now(),
        });
        return;
      }
      await db
        .ref(`challenges/${index.add.uid}/${index.add.code}`)
        .set(index.add.entry);
    }
    if (index.remove)
      await db
        .ref(`challenges/${index.remove.uid}/${index.remove.code}`)
        .remove();
    notices = notices.filter((n) => n.uid);
    if (after?.mode === "builder")
      notices = notices.map((n) => ({
        ...n,
        route: `/construtor/online/${n.code}`,
      }));
    for (const notice of notices) {
      try {
        const sent = await send(notice);
        logger.info("aviso", { kind: notice.kind, code: notice.code, sent });
      } catch (error) {
        logger.error("falha no aviso", {
          code: notice.code,
          error: String(error),
        });
      }
    }
  },
);

/** Manda um aviso e registra (falha no envio não derruba a Function). */
async function notify(notice) {
  try {
    const sent = await send(notice);
    logger.info("aviso", { kind: notice.kind, sent });
  } catch (error) {
    logger.error("falha no aviso", { kind: notice.kind, error: String(error) });
  }
}
const today = () => new Date().toISOString().slice(0, 10);

export const friendRequestNotice = onValueCreated(
  { ref: "/friendRequests/{to}/{from}", instance: INSTANCE },
  async (event) => {
    const { to, from } = event.params;
    const db = getDatabase();
    const request = event.data.val() ?? {};
    const count = await db
      .ref(`friendRequestCount/${from}/${today()}`)
      .transaction((n) => (n ?? 0) + 1);
    if ((count.snapshot.val() ?? 0) > FRIEND_REQUESTS_PER_DAY) {
      logger.warn("pedidos de amizade demais", { from });
      await event.data.ref.remove();
      return;
    }
    // Os dois pediram ao mesmo tempo: vira amizade direto.
    const theirs = await db.ref(`friendRequests/${from}/${to}`).get();
    if (theirs.exists()) {
      const other = theirs.val();
      await db.ref().update({
        [`friends/${to}/${from}`]: entryOf(request),
        [`friends/${from}/${to}`]: entryOf(other),
        [`friendRequests/${to}/${from}`]: null,
        [`friendRequests/${from}/${to}`]: null,
      });
      return;
    }
    await notify({
      uid: to,
      kind: "friendRequest",
      code: `amigo-${from}`,
      rival: request.name?.trim() || "?",
      route: FRIENDS_ROUTE,
    });
  },
);
const entryOf = (e) => ({
  name: e?.name?.trim() || "?",
  avatar: e?.avatar ?? "jogador",
  ...(e?.frame ? { frame: e.frame } : {}),
  at: Date.now(),
});

export const friendLink = onValueWritten(
  { ref: "/friends/{a}/{b}", instance: INSTANCE },
  async (event) => {
    const { a, b } = event.params;
    const db = getDatabase();
    const mirror = await db.ref(`friends/${b}/${a}`).get();
    const action = friendLinkAction(
      event.data.before.val(),
      event.data.after.val(),
      mirror.exists(),
    );
    if (action === "unmirror") await mirror.ref.remove();
    if (action !== "mirror") return;
    // Quem aceitou (a) aparece na lista de quem pediu (b) com o perfil público.
    const profile = (await db.ref(`profiles/${a}`).get()).val();
    await db.ref().update({
      [`friends/${b}/${a}`]: entryOf(profile),
      [`friendRequests/${a}/${b}`]: null,
      [`friendRequests/${b}/${a}`]: null,
    });
    await notify({
      uid: b,
      kind: "friendAccepted",
      code: `amigo-${a}`,
      rival: profile?.name?.trim() || "?",
      route: FRIENDS_ROUTE,
    });
  },
);

export const giftNotice = onValueCreated(
  { ref: "/gifts/{to}/{id}", instance: INSTANCE },
  async (event) => {
    const { to, id } = event.params;
    const gift = event.data.val() ?? {};
    if (!gift.from) return;
    const count = await getDatabase()
      .ref(`giftNoticeCount/${gift.from}/${today()}`)
      .transaction((n) => (n ?? 0) + 1);
    if ((count.snapshot.val() ?? 0) > GIFT_NOTICES_PER_DAY) {
      logger.warn("avisos de presente demais", { from: gift.from });
      return;
    }
    await notify({
      uid: to,
      kind: "gift",
      code: `presente-${id}`,
      rival: gift.name?.trim() || "?",
      route: GIFTS_ROUTE,
    });
  },
);

/**
 * Mensagem da equipe para um jogador (ex.: resposta a uma sugestão): o dono grava
 * `teamMessages/{uid}/{id}` ({ title, body, at }) pelo Firebase CLI; o app mostra no sino e esta
 * Function avisa os aparelhos do jogador. Texto livre, no idioma que o dono escreveu.
 */
export const teamMessageNotice = onValueCreated(
  { ref: "/teamMessages/{uid}/{id}", instance: INSTANCE },
  async (event) => {
    const { uid, id } = event.params;
    const message = teamMessageText(event.data.val());
    if (!message) {
      logger.warn("mensagem da equipe sem título ou texto", { uid, id });
      return;
    }
    const sent = await send({
      uid,
      kind: "team",
      code: `equipe-${id}`,
      route: "/",
      ...message,
    });
    logger.info("mensagem da equipe avisada", { uid, id, sent });
  },
);

export const seasonGiftNotice = onValueCreated(
  { ref: "/broadcasts/{id}", instance: INSTANCE, timeoutSeconds: 540 },
  async (event) => {
    const { id } = event.params;
    const db = getDatabase();
    // Uma vez só por id, mesmo se o gatilho repetir.
    const lock = await db
      .ref(`broadcastsSent/${id}`)
      .transaction((v) => (v ? undefined : Date.now()));
    if (!lock.committed) return;
    const value = event.data.val();
    const all = (await db.ref("push").get()).val() ?? {};
    const byLang = new Map();
    for (const [uid, keys] of Object.entries(all))
      for (const [key, v] of Object.entries(keys ?? {})) {
        if (!v?.token) continue;
        const lang = pushLangOf(v.lang);
        byLang.set(lang, [
          ...(byLang.get(lang) ?? []),
          { uid, key, token: v.token },
        ]);
      }
    let sent = 0;
    let failed = 0;
    for (const [lang, list] of byLang) {
      const message = broadcastMessage(value, lang);
      if (!message) continue;
      const { title, body, route, kind } = message;
      for (let i = 0; i < list.length; i += 500) {
        const chunk = list.slice(i, i + 500);
        const res = await getMessaging().sendEachForMulticast({
          tokens: chunk.map((t) => t.token),
          notification: { title, body },
          data: { route, kind, code: id },
          apns: apnsFor(id),
          android: {
            priority: "high",
            collapseKey: id,
            notification: {
              channelId: "duelo",
              icon: "ic_stat_wordquest",
              tag: id,
            },
          },
        });
        sent += res.successCount;
        failed += res.failureCount;
        await Promise.all(
          res.responses.map((r, j) =>
            !r.success && GONE.has(r.error?.code)
              ? db.ref(`push/${chunk[j].uid}/${chunk[j].key}`).remove()
              : null,
          ),
        );
      }
    }
    await db.ref(`broadcastsSent/${id}`).set({ at: Date.now(), sent, failed });
    logger.info("presente do jogo avisado", { id, sent, failed });
  },
);

/**
 * Uma vez só: grava o resumo das salas abertas de antes do `roomInfo` (depois disso, a Function
 * `roomNotices` mantém o resumo a cada mudança).
 */
async function backfillRoomInfo(db) {
  const done = db.ref("roomInfoReady");
  if ((await done.get()).val() === true) return;
  const [playing, waiting] = await Promise.all([
    db.ref("rooms").orderByChild("status").equalTo("playing").get(),
    db.ref("rooms").orderByChild("status").equalTo("waiting").get(),
  ]);
  const rooms = { ...(playing.val() ?? {}), ...(waiting.val() ?? {}) };
  const updates = {};
  for (const [code, room] of Object.entries(rooms))
    updates[code] = roomInfoOf({ ...room, code: room.code ?? code });
  if (Object.keys(updates).length) await db.ref("roomInfo").update(updates);
  await done.set(true);
  logger.info("resumo das salas gravado", {
    rooms: Object.keys(updates).length,
  });
}

export const turnSweep = onSchedule("every 60 minutes", async () => {
  const db = getDatabase();
  const now = Date.now();
  await backfillRoomInfo(db);
  // Só os resumos (centenas de bytes por sala): antes, as salas inteiras de hora em hora.
  const [playing, waiting, reminded] = await Promise.all([
    db.ref("roomInfo").orderByChild("status").equalTo("playing").get(),
    db.ref("roomInfo").orderByChild("status").equalTo("waiting").get(),
    db.ref("reminders").get(),
  ]);
  const remindedRev = reminded.val() ?? {};
  const rooms = { ...(playing.val() ?? {}), ...(waiting.val() ?? {}) };
  for (const [code, room] of Object.entries(rooms)) {
    const action = sweepAction({ ...room, code }, now, remindedRev[code]);
    try {
      if (room.mode === "builder" && action.kind === "timeout") {
        // Construtor: o prazo é aplicado no nó autoritativo; o espelho segue pelo builderMirror.
        await sweepBuilder(code);
      } else if (room.mode === "builder" && action.kind === "expire") {
        await getDatabase()
          .ref(`builderGames/${code}`)
          .transaction((current) => {
            if (current === null) return null;
            const r = cancelNode(current, current.meta?.host?.uid);
            return r.error ? undefined : r.node;
          });
      } else if (action.kind === "timeout" || action.kind === "expire") {
        // Na transação: se alguém jogou agora mesmo, não encerra.
        const result = await db.ref(`rooms/${code}`).transaction((current) => {
          // A 1ª chamada costuma vir com null (o Admin SDK ainda não tem a sala em cache): devolver
          // null faz o Firebase repetir com o valor do servidor. Antes, cancelar aqui fazia nenhuma
          // sala ser encerrada pelo prazo (duelos parados em "jogando" e salas esperando para sempre).
          if (current === null) return null;
          if (current.status !== room.status) return undefined;
          if ((current.updatedAt ?? 0) !== (room.updatedAt ?? 0))
            return undefined;
          return action.kind === "timeout"
            ? {
                ...current,
                status: "abandoned",
                left: action.loser,
                endedBy: ROOM_TIMEOUT,
                updatedAt: now,
              }
            : {
                ...current,
                status: "abandoned",
                left: null,
                endedBy: ROOM_EXPIRED,
                updatedAt: now,
              };
        });
        // A sala já não existe: o resumo que sobrou sai (senão volta a cada hora).
        if (!result.snapshot.exists())
          await db.ref(`roomInfo/${code}`).remove();
      } else if (action.kind === "remind") {
        await send(
          room.mode === "builder"
            ? { ...action.notice, route: `/construtor/online/${code}` }
            : action.notice,
        );
        await db.ref(`reminders/${code}`).set(room.rev ?? 0);
      }
    } catch (error) {
      logger.error("falha na checagem", { code, error: String(error) });
    }
  }
});

/**
 * Assento do jogador na liga desta semana: o mesmo se ele já entrou; senão, o grupo aberto da liga
 * dele (`leagueState/{uid}/tier`, Bronze para quem nunca jogou). Enquanto a semana anterior em que
 * ele jogou não foi fechada (segunda entre 00:00 e 00:05 UTC), responde `{ pending: true }`.
 */
export const leagueJoin = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "login");
  const db = getDatabase();
  const week = weekOf(Date.now());
  const seatRef = db.ref(`leagueSeat/${week}/${uid}`);
  const seat = (await seatRef.get()).val();
  if (seat) return { week, ...seat };
  const last = previousWeek(week);
  const [played, closed, state] = await Promise.all([
    db.ref(`leagueSeat/${last}/${uid}`).get(),
    db.ref(`leagueClosed/${last}`).get(),
    db.ref(`leagueState/${uid}/tier`).get(),
  ]);
  if (played.exists() && !closed.exists()) return { week, pending: true };
  const tier = tierOf(state.val() ?? undefined);
  // Cada idioma tem os seus grupos: quem joga em espanhol só encontra quem joga em espanhol.
  const lang = leagueLangOf(request.data?.lang);
  let taken;
  await db
    .ref(`leagueOpen/${week}/${openKey(tier, lang)}`)
    .transaction((open) => {
      taken = nextSeat(open);
      return taken;
    });
  const mine = { tier, group: groupName(lang, taken.group) };
  // Se duas chamadas correram juntas, vale o assento gravado primeiro.
  const result = await seatRef.transaction((current) => current ?? mine);
  logger.info("liga: entrou", { tier, lang, group: mine.group });
  return { week, ...result.snapshot.val() };
});

/** Semanas guardadas depois de fechadas (as mais antigas são apagadas). */
const KEEP_WEEKS = 3;

export const leagueClose = onSchedule(
  { schedule: "5 0 * * 1", timeZone: "UTC" },
  async () => {
    const db = getDatabase();
    const week = previousWeek(weekOf(Date.now()));
    // Fecha primeiro: daqui em diante as regras recusam XP novo nessa semana.
    await db.ref(`leagueClosed/${week}`).set(true);
    const leagues = (await db.ref(`leagues/${week}`).get()).val() ?? {};
    const entries = Object.entries(closeWeekUpdates(week, leagues));
    for (let i = 0; i < entries.length; i += 500)
      await db.ref().update(Object.fromEntries(entries.slice(i, i + 500)));
    logger.info("liga: semana fechada", { week, players: entries.length });
    // Contagem dos avisos de ultrapassagem: só a do dia vale; os dias anteriores saem aqui.
    const counts = (await db.ref("leaguePassedCount").get()).val() ?? {};
    const stale = {};
    for (const [who, days] of Object.entries(counts))
      for (const day of Object.keys(days ?? {}))
        if (day !== today()) stale[`leaguePassedCount/${who}/${day}`] = null;
    if (Object.keys(stale).length) await db.ref().update(stale);
    // Apaga as semanas antigas (os resultados já estão em leagueState).
    let old = week;
    for (let i = 0; i < KEEP_WEEKS; i++) old = previousWeek(old);
    for (let i = 0; i < 3; i++, old = previousWeek(old))
      await db.ref().update({
        [`leagues/${old}`]: null,
        [`leagueSeat/${old}`]: null,
        [`leagueOpen/${old}`]: null,
      });
  },
);

/**
 * Aviso de ultrapassagem na liga: quando a linha de um jogador sobe de XP, quem ele passou no grupo
 * recebe "fulano passou você na liga!". Cada jogador recebe no máximo PASSED_NOTICES_PER_DAY por
 * dia (dia UTC); quem não tem aparelho com aviso ligado não gasta o limite.
 */
export const leaguePassedNotice = onValueWritten(
  { ref: "/leagues/{week}/{tier}/{group}/{uid}", instance: INSTANCE },
  async (event) => {
    const { week, tier, group, uid } = event.params;
    const before = event.data.before.val();
    const after = event.data.after.val();
    if (!after) return;
    const db = getDatabase();
    const rows = Object.entries(
      (await db.ref(`leagues/${week}/${tier}/${group}`).get()).val() ?? {},
    ).map(([id, r]) => ({ uid: id, xp: r?.xp, at: r?.at }));
    const passed = passedBy(uid, before, after, rows);
    if (!passed.length) return;
    const name = String(after.name ?? "").trim() || "?";
    for (const victim of passed) {
      const tokens = await db.ref(`push/${victim}`).get();
      if (!tokens.exists()) continue;
      const count = await db
        .ref(`leaguePassedCount/${victim}/${today()}`)
        .transaction((n) =>
          (n ?? 0) >= PASSED_NOTICES_PER_DAY ? undefined : (n ?? 0) + 1,
        );
      if (!count.committed) continue;
      await notify({
        uid: victim,
        kind: "leaguePassed",
        // Mesma chave na semana: um aviso novo substitui o anterior na bandeja.
        code: `liga-${week}`,
        rival: name,
        route: LEAGUE_ROUTE,
      });
    }
  },
);

// ---------------------------------------------------------------------------------------------
// Ranking do desafio diário (regras em dailyRank.js). O app não escreve no ranking: as linhas são
// gravadas aqui, depois de conferir o início registrado, o tempo da partida e o teto de pontos.

/** Quem pede, o idioma (um desconhecido vira português) e a data do desafio. */
function dailyArgs(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "login");
  const lang = dailyLangOf(request.data?.lang);
  const date = request.data?.date;
  return { uid, lang, date };
}

/**
 * Começo da primeira partida do desafio do dia: grava a hora (do servidor) uma vez só. Responde
 * `ranked: false` quando o jogador já terminou a partida que vale (as outras são treino).
 */
export const dailyStart = onCall(async (request) => {
  const { uid, lang, date } = dailyArgs(request);
  const now = Date.now();
  if (!dateOpen(lang, date, now)) return { ranked: false, reason: "closed" };
  const db = getDatabase();
  const result = await db
    .ref(`dailyRun/${lang}/${date}/${uid}`)
    .transaction((run) => run ?? { startedAt: now });
  const run = result.snapshot.val() ?? {};
  return { ranked: !run.done, startedAt: run.startedAt };
});

/**
 * Fim da partida que vale para o ranking: confere (finishProblem) e grava a linha do jogador.
 * Devolve a posição dele agora e quantos já entraram no ranking do dia.
 */
export const dailyFinish = onCall(async (request) => {
  const { uid, lang, date } = dailyArgs(request);
  const score = request.data?.score;
  const now = Date.now();
  const db = getDatabase();
  const runRef = db.ref(`dailyRun/${lang}/${date}/${uid}`);
  // Data fora do dia em andamento nem chega a ler o banco (finishProblem recusa como "closed").
  const open = dateOpen(lang, date, now);
  const [run, closed] = open
    ? await Promise.all([
        runRef.get(),
        db.ref(`dailyRankClosed/${lang}/${date}`).get(),
      ])
    : [null, null];
  const problem = finishProblem({
    lang,
    date,
    score,
    run: run?.val(),
    closed: !!closed?.exists(),
    now,
  });
  if (problem) {
    logger.warn("ranking diário: recusado", { lang, date, problem, score });
    throw new HttpsError("failed-precondition", problem, { reason: problem });
  }
  // Só uma linha por jogador e dia, mesmo com duas chamadas juntas.
  // markRunDone: o primeiro passo vem com o cache (null) e não pode cancelar a transação.
  const marked = await runRef.transaction((cur) => markRunDone(cur, now));
  const startedAt = marked.snapshot.val()?.startedAt ?? 0;
  if (!marked.committed || marked.snapshot.val()?.done !== now)
    throw new HttpsError("failed-precondition", "already", {
      reason: "already",
    });
  const row = {
    ...rowLooks(request.data),
    score,
    ms: now - startedAt,
    at: now,
  };
  const dayRef = db.ref(`dailyRank/${lang}/${date}`);
  await dayRef.child(uid).set(row);
  const count = await db
    .ref(`dailyRankCount/${lang}/${date}`)
    .transaction((n) => (n ?? 0) + 1);
  // Quem pode estar à frente: os com os mesmos pontos ou mais.
  const ahead = rowsOf(
    (await dayRef.orderByChild("score").startAt(score).get()).val(),
  );
  const rank = rankOf({ uid, ...row }, ahead);
  const size = Math.max(rank, count.snapshot.val() ?? 0);
  logger.info("ranking diário: entrou", { lang, date, score, rank, size });
  return { rank, size, score };
});

/** O jogador `uid` tem o Play Games conectado (há um `playLinks/{id}` apontando para ele). */
async function playLinked(db, uid) {
  const snap = await db
    .ref("playLinks")
    .orderByChild("uid")
    .equalTo(uid)
    .limitToFirst(1)
    .get();
  return snap.exists();
}

/** Fecha o ranking do dia `date` no idioma `lang`: resultados, pódio para o dono e avisos. */
async function closeDailyRank(db, lang, date) {
  const closedRef = db.ref(`dailyRankClosed/${lang}/${date}`);
  const first = await closedRef.transaction((v) => (v ? undefined : true));
  if (!first.committed) return;
  const rows = rowsOf((await db.ref(`dailyRank/${lang}/${date}`).get()).val());
  if (!rows.length) return;
  const podium = podiumOf(rankDay(rows));
  const linked = new Set();
  for (const r of podium) if (await playLinked(db, r.uid)) linked.add(r.uid);
  const results = closeDay(rows, linked);
  const updates = {};
  for (const { uid, ...result } of results)
    updates[`dailyRankResult/${lang}/${date}/${uid}`] = result;
  updates[`dailyRankAudit/${lang}/${date}`] = results
    .slice(0, podium.length)
    .map((r) => ({ ...rows.find((row) => row.uid === r.uid), ...r }));
  const entries = Object.entries(updates);
  for (let i = 0; i < entries.length; i += 500)
    await db.ref().update(Object.fromEntries(entries.slice(i, i + 500)));
  logger.info("ranking diário: dia fechado", {
    lang,
    date,
    players: results.length,
    prizes: results.filter((r) => r.coins > 0).length,
    noPlay: results.filter((r) => r.noPlay).length,
  });
  // Aviso para todo mundo que jogou (pedido do dono): a posição de ontem e o desafio de hoje.
  for (let i = 0; i < results.length; i += 20)
    await Promise.all(
      results.slice(i, i + 20).map((r) =>
        notify({
          uid: r.uid,
          kind: "dailyRank",
          code: `diario-${date}`,
          rival: "",
          result: { rank: r.rank, size: r.size, coins: r.coins },
          route: DAILY_RANK_ROUTE,
        }),
      ),
    );
}

export const dailyRankClose = onSchedule(
  { schedule: "5 3,12 * * *", timeZone: "UTC", timeoutSeconds: 540 },
  async () => {
    const db = getDatabase();
    const now = Date.now();
    for (const lang of DAILY_LANGS)
      for (const date of datesToClose(lang, now))
        await closeDailyRank(db, lang, date);
    // Dias antigos saem do banco (o app já pagou o que tinha para pagar).
    for (const lang of DAILY_LANGS)
      for (const date of staleDates(now))
        await db.ref().update({
          [`dailyRun/${lang}/${date}`]: null,
          [`dailyRank/${lang}/${date}`]: null,
          [`dailyRankCount/${lang}/${date}`]: null,
          [`dailyRankResult/${lang}/${date}`]: null,
          [`dailyRankAudit/${lang}/${date}`]: null,
          [`dailyRankClosed/${lang}/${date}`]: null,
        });
  },
);

/**
 * Conta ligada ao Google Play Games (regras em account.js). O app manda o código de servidor que o
 * Play Games deu ao jogador; o Google confirma quem ele é (o id do jogador no Play Games) e
 * `playLinks/{playerId}` guarda o uid dele. Se o aparelho está noutra conta, fica a de maior
 * progresso: quando é a outra, vai um token para o aparelho entrar nela (com a liga desta semana,
 * para o aparelho seguir dali).
 */
const PLAY_CLIENT_ID = defineString("PLAY_CLIENT_ID", { default: "" });
const PLAY_CLIENT_SECRET = defineSecret("PLAY_CLIENT_SECRET");

/** Id do jogador no Play Games a partir do código de servidor (troca no Google e pergunta quem é). */
async function playerIdOf(code) {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: PLAY_CLIENT_ID.value(),
      client_secret: PLAY_CLIENT_SECRET.value(),
      grant_type: "authorization_code",
      redirect_uri: "",
    }),
  });
  const token = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !token.access_token) {
    logger.warn("play: código recusado", {
      status: tokenRes.status,
      error: token.error,
    });
    throw new HttpsError("permission-denied", "código do Play Games recusado");
  }
  const meRes = await fetch(
    "https://games.googleapis.com/games/v1/players/me",
    {
      headers: { Authorization: `Bearer ${token.access_token}` },
    },
  );
  const me = await meRes.json().catch(() => ({}));
  if (!meRes.ok || typeof me.playerId !== "string" || !me.playerId)
    throw new HttpsError("unavailable", "Play Games não respondeu");
  return me.playerId;
}

/** Progresso de uma conta para comparar (ver accountScore) e a liga dela nesta semana. */
async function progressOf(db, uid) {
  const week = weekOf(Date.now());
  const [state, seatSnap, profile, friends] = await Promise.all([
    db.ref(`leagueState/${uid}/tier`).get(),
    db.ref(`leagueSeat/${week}/${uid}`).get(),
    db.ref(`profiles/${uid}`).get(),
    db.ref(`friends/${uid}`).get(),
  ]);
  const seat = seatSnap.val();
  const row = seat
    ? (
        await db
          .ref(`leagues/${week}/${seat.tier}/${seat.group}/${uid}/xp`)
          .get()
      ).val()
    : null;
  const p = profile.val() ?? {};
  return {
    tier: tierOf(state.val() ?? undefined),
    weekXp: Number(row) || 0,
    duelWins: Number(p.duelWins) || 0,
    words: Number(p.words) || 0,
    friends: Object.keys(friends.val() ?? {}).length,
    league: seat
      ? { week, tier: seat.tier, group: seat.group, xp: Number(row) || 0 }
      : null,
  };
}

/** A conta tem uma conta Google ligada no Firebase Auth (provedor `google.com`). */
async function hasGoogle(uid) {
  try {
    const user = await getAuth().getUser(uid);
    return user.providerData.some((p) => p.providerId === "google.com");
  } catch {
    return false;
  }
}

export const playLink = onCall(
  { secrets: [PLAY_CLIENT_SECRET] },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "login");
    const code = request.data?.code;
    if (typeof code !== "string" || !code || code.length > 2048)
      throw new HttpsError("invalid-argument", "código");
    if (!PLAY_CLIENT_ID.value())
      throw new HttpsError("failed-precondition", "não configurado");
    const playerId = await playerIdOf(code);
    const db = getDatabase();
    const linkRef = db.ref(`playLinks/${playerId}`);
    const linked = (await linkRef.child("uid").get()).val();
    const first = playLinkAction({
      linked,
      caller: uid,
      callerHasGoogle: linked && linked !== uid ? await hasGoogle(uid) : false,
    });
    if (first === "link") {
      await linkRef.set({ uid, at: Date.now() });
      if (!linked) logger.info("play: conta ligada");
      return { uid };
    }
    if (first === "conflict") {
      // Conta com Google: não troca, não mexe em `playLinks` (o Play Games continua do outro jogador).
      logger.info("play: conflito com conta Google");
      return { uid, conflict: true };
    }
    const [theirs, mine] = await Promise.all([
      progressOf(db, linked),
      progressOf(db, uid),
    ]);
    if (keepAccount(theirs, mine) === "caller") {
      await linkRef.set({ uid, at: Date.now() });
      logger.info("play: ficou a conta deste aparelho", { tier: mine.tier });
      return { uid };
    }
    logger.info("play: aparelho passa para a conta ligada", {
      tier: theirs.tier,
    });
    return {
      uid: linked,
      token: await getAuth().createCustomToken(linked),
      tier: theirs.tier,
      league: theirs.league,
    };
  },
);

/** Exclui a conta de quem chama. `confirm` evita que uma chamada por engano apague alguém. */
export const deleteAccount = onCall(
  { timeoutSeconds: 300 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "login");
    if (request.data?.confirm !== true)
      throw new HttpsError("invalid-argument", "confirm");
    const { matches } = await deletePlayer(getDatabase(), uid, () =>
      getAuth()
        .deleteUser(uid)
        .catch((e) => {
          // Já apagada numa tentativa anterior: está como deveria.
          if (e?.code !== "auth/user-not-found") throw e;
        }),
    );
    logger.info("conta excluída", { matches });
    return { ok: true };
  },
);

// ---------------------------------------------------------------------------------------------
// Construtor de Palavras online (plano: docs/planos/construtor-palavras.md). Tudo o que muda uma
// partida passa por aqui, numa transação sobre `builderGames/{code}` inteiro: o cliente não escreve
// nada da partida (database.rules.json), só chama estas Functions.
// ---------------------------------------------------------------------------------------------

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () =>
  Array.from(
    crypto.randomBytes(6),
    (b) => CODE_CHARS[b % CODE_CHARS.length],
  ).join("");
const gameRef = (code) => getDatabase().ref(`builderGames/${code}`);
const validCode = (code) =>
  typeof code === "string" && /^[A-Z2-9]{6}$/.test(code);

function needAuth(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "login");
  return uid;
}
function seatFrom(uid, data) {
  const s = data?.seat ?? {};
  return {
    uid,
    name: String(s.name ?? "").slice(0, 30),
    avatar: String(s.avatar ?? "jogador"),
    frame: s.frame,
  };
}

/**
 * Aplica `fn(node)` numa transação sobre o nó da partida. `fn` devolve { node, reply } ou { error }.
 * O Admin SDK chama primeiro com null (sem cache): devolver null faz repetir com o valor real.
 */
async function transact(code, fn) {
  let outcome = null;
  const res = await gameRef(code).transaction((current) => {
    if (current === null) {
      outcome = { error: "missing" };
      return null;
    }
    outcome = fn(current);
    if (outcome.error) return undefined; // nada muda
    return outcome.repeated ? undefined : outcome.node;
  });
  if (!outcome) throw new HttpsError("internal", "sem resultado");
  if (outcome.error) throw new HttpsError("failed-precondition", outcome.error);
  if (!res.committed && !outcome.repeated)
    throw new HttpsError("aborted", "conflito");
  return outcome.reply ?? { ok: true };
}

/** Um dos dois bloqueou o outro (`blocks/{quem}/{bloqueado}`): não jogam juntos. */
async function blockedPair(a, b) {
  if (!a || !b) return false;
  const db = getDatabase();
  const [ab, ba] = await Promise.all([
    db.ref(`blocks/${a}/${b}`).get(),
    db.ref(`blocks/${b}/${a}`).get(),
  ]);
  return ab.exists() || ba.exists();
}

/** Cria uma partida esperando o 2º jogador (busca ou convite de amigo). */
async function createGame(uid, data) {
  const lang = data?.lang;
  const preset = data?.preset;
  if (!BUILDER_LANGS.includes(lang) || !isPreset(preset))
    throw new HttpsError("invalid-argument", "lang/preset");
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    const made = createNode({
      code,
      host: seatFrom(uid, data),
      lang,
      preset,
      invite: data?.invite,
      dictVersion: currentVersion(lang),
      seed: crypto.randomBytes(16).toString("hex"),
    });
    if (made.error) throw new HttpsError("invalid-argument", made.error);
    const res = await gameRef(code).transaction((current) =>
      current === null ? made.node : undefined,
    );
    if (res.committed) return code;
  }
  throw new HttpsError("resource-exhausted", "código");
}

/** Busca: entra numa partida esperando do MESMO idioma e tipo, ou abre uma nova no lobby. */
export const builderFind = onCall(async (request) => {
  const uid = needAuth(request);
  const { lang, preset } = request.data ?? {};
  if (!BUILDER_LANGS.includes(lang) || !isPreset(preset))
    throw new HttpsError("invalid-argument", "lang/preset");
  const lobby = getDatabase().ref(`builderLobby/${lang}/${preset}`);
  // tenta pegar a vez de outro jogador (no máximo 3 entradas mortas seguidas)
  for (let i = 0; i < 3; i++) {
    let taken = null;
    const waiting = (await lobby.get()).val();
    if (waiting && (await blockedPair(uid, waiting.uid))) break;
    await lobby.transaction((entry) => {
      taken = null;
      if (!entry) return entry;
      if (entry.uid === uid) return entry;
      if (Date.now() - (entry.at ?? 0) > LOBBY_FRESH_MS) return null;
      taken = entry;
      return null;
    });
    if (!taken) break;
    try {
      await transact(taken.code, (node) =>
        joinNode(node, seatFrom(uid, request.data)),
      );
      return { code: taken.code, joined: true };
    } catch {
      /* a partida sumiu ou foi cancelada: tenta a próxima */
    }
  }
  const code = await createGame(uid, request.data);
  await lobby.set({ code, uid, at: Date.now() });
  return { code, joined: false };
});

/** Convite direto a um amigo (só se o app dele já tem o Construtor). */
export const builderCreate = onCall(async (request) => {
  const uid = needAuth(request);
  const invite = request.data?.invite;
  if (!invite?.uid || invite.uid === uid)
    throw new HttpsError("invalid-argument", "convite");
  if (await blockedPair(uid, invite.uid))
    throw new HttpsError("permission-denied", "blocked");
  const caps = (
    await getDatabase().ref(`profiles/${invite.uid}/caps/builder`).get()
  ).val();
  if (caps !== true)
    throw new HttpsError("failed-precondition", "rival_outdated");
  return { code: await createGame(uid, request.data) };
});

export const builderJoin = onCall(async (request) => {
  const uid = needAuth(request);
  const code = request.data?.code;
  if (!validCode(code)) throw new HttpsError("invalid-argument", "código");
  const meta = (await gameRef(code).child("meta").get()).val();
  // Quem já está na partida continua nela.
  if (meta?.guest?.uid !== uid && (await blockedPair(uid, meta?.host?.uid)))
    throw new HttpsError("permission-denied", "blocked");
  return transact(code, (node) => joinNode(node, seatFrom(uid, request.data)));
});

export const builderCancel = onCall(async (request) => {
  const uid = needAuth(request);
  const code = request.data?.code;
  if (!validCode(code)) throw new HttpsError("invalid-argument", "código");
  const reply = await transact(code, (node) => cancelNode(node, uid));
  const lobby = getDatabase().ref(
    `builderLobby/${request.data?.lang}/${request.data?.preset}`,
  );
  if (
    BUILDER_LANGS.includes(request.data?.lang) &&
    isPreset(request.data?.preset)
  )
    await lobby.transaction((entry) => (entry?.code === code ? null : entry));
  return reply;
});

/** Jogada, troca, passar ou desistir. Validação definitiva aqui (o cliente só mostra a prévia). */
export const builderAct = onCall(async (request) => {
  const uid = needAuth(request);
  const data = request.data ?? {};
  if (!validCode(data.code)) throw new HttpsError("invalid-argument", "código");
  const snap = await gameRef(data.code).child("meta/lang").get();
  const lang = snap.val();
  const version = (await gameRef(data.code).child("public/json").get()).val();
  const dictVersion = version ? JSON.parse(version).dictVersion : null;
  const dict = lang && dictVersion ? await dictionary(lang, dictVersion) : null;
  if (!dict) throw new HttpsError("failed-precondition", "missing");
  return transact(data.code, (node) =>
    actNode(
      node,
      uid,
      {
        type: data.type,
        moveId: data.moveId,
        expectedRev: data.expectedRev,
        seq: data.seq,
        placements: data.placements,
        tileIds: data.tileIds,
      },
      dict,
    ),
  );
});

/** Resgate idempotente do prêmio calculado pelo servidor. */
export const builderClaim = onCall(async (request) => {
  const uid = needAuth(request);
  const { code, claimId } = request.data ?? {};
  if (!validCode(code)) throw new HttpsError("invalid-argument", "código");
  return transact(code, (node) => claimNode(node, uid, claimId));
});

/** Espelho em rooms/{code} (avisos, desafios, "Minhas partidas"): idempotente pela revisão. */
export const builderMirror = onValueWritten(
  { ref: "/builderGames/{code}/public", instance: INSTANCE },
  async (event) => {
    const pub = event.data.after.val();
    if (!pub?.json) return;
    const room = mirrorOf(pub);
    await getDatabase()
      .ref(`rooms/${event.params.code}`)
      .transaction((current) => {
        if (current && current.mode !== "builder") return undefined; // nunca mexe numa sala clássica
        if (current && (current.rev ?? 0) > room.rev) return undefined;
        if (
          current &&
          current.rev === room.rev &&
          current.status === room.status
        )
          return undefined;
        return room;
      });
  },
);

/** Prazo de 48 h das partidas do Construtor (chamado pelo turnSweep). */
async function sweepBuilder(code) {
  await gameRef(code).transaction((current) => {
    if (current === null) return null;
    return timeoutNode(current) ?? undefined;
  });
}
/** Pacote do app na Play (para a API de compras). */
const PACKAGE = "br.com.wordquest.game";

/**
 * Token de acesso à API da Google Play com a conta de serviço desta Function (precisa ter acesso ao
 * app na Play Console, em "Usuários e permissões", com permissão de ver pedidos).
 */
async function playApiToken() {
  const res = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=https://www.googleapis.com/auth/androidpublisher",
    { headers: { "Metadata-Flavor": "Google" } },
  );
  if (!res.ok) throw new Error(`metadata ${res.status}`);
  return (await res.json()).access_token;
}

/** Compra assinada pela Apple, vinda do iPhone (`store: "apple"`), já conferida (functions/appleIap.js). */
function applePurchase(token) {
  if (typeof token !== "string" || !token || token.length > APPLE_TOKEN_MAX)
    throw new HttpsError("invalid-argument", "token");
  const p = readApplePurchase(token);
  if (!p) {
    logger.warn("apple: assinatura não confere");
    throw new HttpsError("not-found", "compra");
  }
  return p;
}

/**
 * Pacote de moedas comprado na App Store. A mesma compra assinada continua válida depois de entregue,
 * então o registro no banco a prende ao primeiro jogador: ele pode pedir de novo (o app fechou antes
 * de somar as moedas; o jogo não soma o mesmo pedido duas vezes), outro jogador não.
 */
async function appleCoins(uid, productId, token) {
  const p = applePurchase(token);
  const coins = applePackCoins(p, productId);
  if (!coins) {
    logger.warn("apple: pacote não vale", {
      productId,
      got: p.productId ?? null,
      environment: p.environment ?? null,
      revoked: !!p.revocationDate,
    });
    throw new HttpsError("failed-precondition", "compra");
  }
  const test = appleTest(p);
  const { committed } = await getDatabase()
    .ref(`coinPurchases/${appleKey(p)}`)
    .transaction((current) => {
      if (current) return current.uid === uid ? current : undefined;
      return {
        uid,
        productId,
        coins,
        at: Date.now(),
        store: "apple",
        test,
        country: p.storefront ?? null,
      };
    });
  if (!committed) {
    logger.warn("apple: compra de outro jogador", { productId });
    throw new HttpsError("failed-precondition", "compra");
  }
  logger.info("apple: moedas entregues", { productId, coins, test });
  return { coins };
}

/** Assinatura Plus da App Store. */
async function applePremium(uid, productId, token) {
  if (productId !== PLUS_ID)
    throw new HttpsError("invalid-argument", "produto");
  const p = applePurchase(token);
  const plus = applePlus(p, Date.now());
  if (!plus) {
    logger.info("apple: plus sem direito", {
      got: p.productId ?? null,
      environment: p.environment ?? null,
      revoked: !!p.revocationDate,
    });
    throw new HttpsError("failed-precondition", "expirada");
  }
  await getDatabase()
    .ref(`premiumPurchases/${appleKey(p)}`)
    .set({
      uid,
      productId,
      plan: plus.plan,
      until: plus.until,
      at: Date.now(),
      store: "apple",
      test: appleTest(p),
      country: p.storefront ?? null,
    });
  return { plusUntil: plus.until, plan: plus.plan };
}

/**
 * Pacote de moedas comprado: confere a compra na Google Play e devolve as moedas do pacote. Só
 * vale compra paga e ainda não consumida (o app consome depois de somar as moedas).
 */
export const coinPurchase = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "login");
  const productId = request.data?.productId;
  const token = request.data?.token;
  const coins = PACK_COINS[productId];
  if (!coins) throw new HttpsError("invalid-argument", "produto");
  if (request.data?.store === "apple") return appleCoins(uid, productId, token);
  if (typeof token !== "string" || !token || token.length > 4096)
    throw new HttpsError("invalid-argument", "token");
  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${await playApiToken()}` },
  });
  if (res.status === 401 || res.status === 403) {
    logger.error("compra: sem acesso à API da Play", { status: res.status });
    throw new HttpsError("failed-precondition", "play");
  }
  if (!res.ok) {
    logger.warn("compra: não encontrada", { status: res.status, productId });
    throw new HttpsError("not-found", "compra");
  }
  const purchase = await res.json();
  if (!purchaseValid(purchase)) {
    logger.warn("compra: não vale", {
      productId,
      purchaseState: purchase.purchaseState,
      consumptionState: purchase.consumptionState,
    });
    throw new HttpsError("failed-precondition", "compra");
  }
  const order = purchase.orderId || token;
  await getDatabase()
    .ref(`coinPurchases/${purchaseKey(order)}`)
    .set({
      uid,
      productId,
      coins,
      at: Date.now(),
      // purchaseType 0 = conta de teste da Play (sem cobrança de verdade).
      test: purchase.purchaseType === 0,
      country: purchase.regionCode ?? null,
    });
  logger.info("compra: moedas entregues", {
    productId,
    coins,
    test: purchase.purchaseType === 0,
  });
  return { coins };
});

// ---- Crie seu tema ----
const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const JEV_API_KEY = defineSecret("JEV_API_KEY");

/** Uma chamada ao Jev (TypeSafe); devolve o corpo da resposta. */
async function askJev(pedido) {
  const res = await fetch(JEV_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${JEV_API_KEY.value()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(pedido),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok)
    throw new Error(`Jev ${res.status}: ${(await res.text()).slice(0, 150)}`);
  return res.json();
}

/** Faz um pedido à API Responses da OpenAI; devolve o texto JSON da resposta. */
async function askOpenAI(pedido, ms = 110_000) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY.value()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(pedido),
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) {
    logger.error("tema: OpenAI recusou", { status: res.status });
    throw new HttpsError("unavailable", "ia");
  }
  const body = await res.json();
  if (body.status === "incomplete") {
    logger.warn("tema: resposta incompleta", {
      reason: body.incomplete_details?.reason,
    });
    throw new HttpsError("unavailable", "ia");
  }
  const text = (body.output ?? [])
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text)
    .join("");
  const usage = body.usage ?? {};
  return {
    text,
    input: usage.input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
  };
}

export const temaIA = onCall(
  {
    secrets: [OPENAI_API_KEY, JEV_API_KEY],
    timeoutSeconds: 240,
    // A conferência das grades (contarGrades) monta até 10 tabuleiros: precisa de 1 CPU inteira.
    memory: "512MiB",
    cpu: 1,
    // Trava contra robôs: só o jogo verdadeiro (App Check) chama a IA, que custa por pedido.
    enforceAppCheck: true,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "login");
    const pedido = limparTema(request.data?.tema);
    if (pedido.length < 2) throw new HttpsError("invalid-argument", "tema");
    const lang = langOf(request.data?.lang);
    const chaves = chavesTema(pedido, lang);
    const db = getDatabase();
    const log = (extra) =>
      db
        .ref("temaIA/log")
        .push({ uid, pedido, lang, at: Date.now(), ...extra });
    // Limite de temas por dia, contando também os que vêm do cache. Se falhar, devolve a vez.
    const usoRef = db.ref(`temaIA/uso/${uid}/${dayKey()}`);
    const tx = await usoRef.transaction((n) =>
      (n ?? 0) >= TEMAS_POR_DIA ? undefined : (n ?? 0) + 1,
    );
    if (!tx.committed) throw new HttpsError("resource-exhausted", "limite");
    const restantes = Math.max(0, TEMAS_POR_DIA - (tx.snapshot.val() ?? 0));
    const giveBack = () => usoRef.transaction((n) => Math.max(0, (n ?? 1) - 1));
    // Cache: o mesmo tema (sem acento, maiúsculas nem plural) não chama a IA de novo.
    const cacheDe = (chave) => db.ref(`temaIA/cache/${lang}/${chave}`);
    let cached = null;
    let chaveHit = null;
    for (const chave of chaves) {
      const c = (await cacheDe(chave).get()).val();
      if (
        c &&
        Date.now() - (c.at ?? 0) < CACHE_MS &&
        (c.palavras?.length ?? 0) >= MIN_ENTRADAS
      ) {
        cached = c;
        chaveHit = chave;
        break;
      }
    }
    if (cached) {
      await cacheDe(chaveHit).child("pedidos").set(ServerValue.increment(1));
      // Tema guardado antes do banco do Jev: escolhe agora e guarda (uma vez por tema).
      // (`bancoJev` marca que já foi escolhido: lista vazia não fica gravada no banco de dados.)
      let banco = cached.bancoJev ? (cached.banco ?? []) : null;
      if (!banco) {
        const r = await bancoDoTemaJev(
          cached.tema,
          lang,
          askJev,
          cached.palavras.map((p) => p.palavra),
          (msg, data) => logger.warn(msg, data),
        ).catch(() => null);
        if (r) {
          banco = r.palavras;
          await cacheDe(chaveHit).update({ banco, bancoJev: true });
        }
      }
      await log({ tema: cached.tema, cache: true, n: cached.palavras.length });
      return {
        tema: cached.tema,
        aviso: cached.aviso ?? "",
        palavras: cached.palavras,
        banco,
        restantes,
      };
    }
    const t0 = Date.now();
    let result;
    try {
      result = await gerarTema(
        pedido,
        lang,
        askOpenAI,
        (msg, data) => logger.warn(msg, data),
        null,
        askJev,
      );
    } catch (e) {
      await giveBack();
      if (e instanceof HttpsError) throw e;
      if (e?.message === "lista") throw new HttpsError("unavailable", "lista");
      logger.error("tema: falha", { message: String(e?.message ?? e) });
      throw new HttpsError("unavailable", "ia");
    }
    const { tema, tokens, removidas, corrigidas } = result;
    // Guarda pelo que o jogador digitou e pelo nome do tema que a IA usou ("time do flamengo" e
    // "Flamengo" dão no mesmo). Tema adaptado (com aviso) fica só pelo pedido.
    const entrada = {
      tema,
      aviso: result.aviso,
      palavras: result.palavras,
      pedido,
      grades: result.grades,
      ...(result.banco && { banco: result.banco, bancoJev: true }),
      pedidos: 1,
      at: Date.now(),
    };
    const salvarEm = new Set([chaveTema(pedido, lang)]);
    if (!result.aviso) salvarEm.add(chaveTema(tema, lang));
    await Promise.all([...salvarEm].map((k) => cacheDe(k).set(entrada)));
    await log({
      tema,
      cache: false,
      n: result.palavras.length,
      geradas: result.geradas,
      removidas: removidas
        .map((r) => (typeof r === "string" ? r : `${r.palavra}:${r.motivo}`))
        .join(" "),
      corrigidas: corrigidas.map((c) => `${c.palavra}:${c.pista}`).join(" | "),
      grades: Object.values(result.grades).join("/"),
      completadas: result.completadas,
      banco: result.banco?.length ?? -1,
      jevInput: result.jevBanco?.input ?? 0,
      seconds: Math.round((Date.now() - t0) / 1000),
      ...tokens,
    });
    logger.info("tema: criado", {
      pedido,
      tema,
      n: result.palavras.length,
      ...tokens,
    });
    return {
      tema,
      aviso: result.aviso,
      palavras: result.palavras,
      banco: result.banco,
      restantes,
    };
  },
);

/**
 * "Sem anúncios" ou a assinatura Plus: confere a compra na Google Play e devolve o direito. O app
 * chama na compra e a cada abertura (renovação, cancelamento e reembolso aparecem aqui).
 * Resposta: `{ noAds: true }` ou `{ plusUntil, plan }`; sem direito, erro `failed-precondition`.
 */
export const premiumPurchase = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "login");
  const productId = request.data?.productId;
  const token = request.data?.token;
  if (productId !== NO_ADS_ID && productId !== PLUS_ID)
    throw new HttpsError("invalid-argument", "produto");
  if (request.data?.store === "apple")
    return applePremium(uid, productId, token);
  if (typeof token !== "string" || !token || token.length > 4096)
    throw new HttpsError("invalid-argument", "token");
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases`;
  const url =
    productId === PLUS_ID
      ? `${base}/subscriptionsv2/tokens/${encodeURIComponent(token)}`
      : `${base}/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${await playApiToken()}` },
  });
  if (res.status === 401 || res.status === 403) {
    logger.error("premium: sem acesso à API da Play", { status: res.status });
    throw new HttpsError("failed-precondition", "play");
  }
  if (!res.ok) {
    logger.warn("premium: não encontrada", { status: res.status, productId });
    throw new HttpsError("not-found", "compra");
  }
  const body = await res.json();
  const db = getDatabase();
  if (productId === NO_ADS_ID) {
    if (!noAdsValid(body)) {
      logger.warn("premium: sem anúncios não vale", {
        purchaseState: body.purchaseState,
      });
      throw new HttpsError("failed-precondition", "compra");
    }
    const order = body.orderId || token;
    await db.ref(`premiumPurchases/${purchaseKey(order)}`).set({
      uid,
      productId,
      at: Date.now(),
      test: body.purchaseType === 0,
      country: body.regionCode ?? null,
    });
    return { noAds: true };
  }
  const plus = plusEntitlement(body, Date.now());
  if (!plus) {
    logger.info("premium: plus sem direito", {
      state: body.subscriptionState,
    });
    throw new HttpsError("failed-precondition", "expirada");
  }
  const order = body.latestOrderId || token;
  await db.ref(`premiumPurchases/${purchaseKey(order)}`).set({
    uid,
    productId,
    plan: plus.plan ?? null,
    until: plus.until,
    state: body.subscriptionState,
    at: Date.now(),
    test: plus.test,
    country: body.regionCode ?? null,
  });
  return { plusUntil: plus.until, plan: plus.plan ?? null };
});
