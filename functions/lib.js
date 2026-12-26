/**
 * Regras puras das notificações do duelo por turnos (sem Firebase): quem avisar quando a sala muda,
 * o texto de cada aviso e o que a checagem de hora em hora faz com cada partida. Testadas em
 * src/tests/push-functions.test.ts; usadas por index.js.
 *
 * A sala é a mesma do app (src/game/online.ts): `state` vai como texto (JSON) do ponto de vista de
 * quem criou ("p" = host, "ai" = convidado).
 */

/** Prazo de cada jogada (igual ao do app, TURN_DEADLINE_MS). */
export const TURN_DEADLINE_MS = 48 * 60 * 60 * 1000;
/** Lembrete quando faltam isto ou menos para o prazo acabar. */
export const REMIND_BEFORE_MS = 12 * 60 * 60 * 1000;
/** Sala esperando alguém há mais que isto é encerrada sem vencedor (igual ao app). */
export const ROOM_EXPIRE_MS = TURN_DEADLINE_MS;
export const ROOM_TIMEOUT = "prazo";
export const ROOM_EXPIRED = "expirada";
/** Desafio recusado pelo convidado (igual ao app, ROOM_DECLINED). */
export const ROOM_DECLINED = "recusado";
/** Máximo de desafios diretos que um jogador manda por dia. */
export const CHALLENGES_PER_DAY = 10;
/** Máximo de pedidos de amizade que um jogador manda por dia. */
export const FRIEND_REQUESTS_PER_DAY = 20;
/** Onde o aviso de amizade leva (a aba Amigos do Perfil). */
export const FRIENDS_ROUTE = "/profile?aba=amigos";
/** Avisos de presente que um jogador faz sair por dia (o presente chega mesmo sem aviso). */
export const GIFT_NOTICES_PER_DAY = 30;
/** Onde o aviso de presente leva (a aba Amigos, com os presentes no topo). */
export const GIFTS_ROUTE = FRIENDS_ROUTE;
/** Presente do próprio jogo: abre a tela inicial, onde fica a janela do presente. */
export const SEASON_GIFT_ROUTE = "/";
/** Para onde leva o aviso de ultrapassagem na liga. */
export const LEAGUE_ROUTE = "/liga";
/** Para onde leva o aviso do resultado do ranking do desafio diário. */
export const DAILY_RANK_ROUTE = "/daily";

/**
 * O que a Function faz quando `friends/{a}/{b}` muda: quem aceitou grava o próprio lado e a
 * Function grava o do outro ("mirror"); quem desfaz apaga o próprio lado e a Function apaga o do
 * outro ("unmirror"). `mirror` diz se o outro lado já existe (assim a cópia não volta em eco).
 */
export function friendLinkAction(before, after, mirror) {
  if (!before && after && !mirror) return "mirror";
  if (before && !after && mirror) return "unmirror";
  return "none";
}

const parse = (state) => {
  try {
    return typeof state === "string" ? JSON.parse(state) : state;
  } catch {
    return undefined;
  }
};
/** Quem está na vez (uid) numa partida em jogo (sala inteira ou o resumo de `roomInfoOf`). */
export function turnUid(room) {
  if (!room || room.status !== "playing") return undefined;
  const turn =
    room.state === undefined ? room.turn : parse(room.state)?.versus?.turn;
  return turn === "p"
    ? room.host?.uid
    : turn === "ai"
      ? room.guest?.uid
      : undefined;
}
/** Campos da sala copiados para o resumo (`roomInfo/<código>`). */
const INFO_FIELDS = [
  "code",
  "status",
  "host",
  "guest",
  "invite",
  "rules",
  "source",
  "lang",
  "createdAt",
  "updatedAt",
  "left",
  "endedBy",
  "rev",
];
/**
 * Resumo da sala (`roomInfo/<código>`, centenas de bytes): o que a lista "Minhas partidas" e a
 * conferência de prazos precisam, sem a grade, o estado inteiro, o chat e a presença (KB por sala).
 * Gravado pela Function a cada mudança da sala; `null` quando a sala some.
 */
export function roomInfoOf(room) {
  if (!room?.state) return null;
  const state = parse(room.state);
  const info = { turn: state?.versus?.turn ?? null };
  for (const key of INFO_FIELDS)
    if (room[key] !== undefined) info[key] = room[key];
  if (state?.scores)
    info.scores = { p: state.scores.p ?? 0, ai: state.scores.ai ?? 0 };
  return info;
}
const seatOf = (room, uid) =>
  room.host?.uid === uid
    ? room.host
    : room.guest?.uid === uid
      ? room.guest
      : undefined;
const otherOf = (room, uid) =>
  room.host?.uid === uid
    ? room.guest
    : room.guest?.uid === uid
      ? room.host
      : undefined;
const nameOf = (seat) => seat?.name?.trim() || "?";

/** Resultado de quem é `uid` numa partida terminada. */
function resultOf(room, uid) {
  const scores = parse(room.state)?.scores ?? {};
  const host = scores.p ?? 0;
  const guest = scores.ai ?? 0;
  const mine = room.host?.uid === uid ? host : guest;
  const theirs = room.host?.uid === uid ? guest : host;
  return mine > theirs ? "win" : mine === theirs ? "draw" : "loss";
}

/**
 * Avisos a mandar quando a sala passa de `before` para `after`:
 * - jogada nova → quem está na vez agora ("turn");
 * - partida terminada → quem não fez a última jogada (o resultado dele);
 * - prazo vencido → os dois (quem venceu e quem perdeu).
 */
export function noticesFor(before, after) {
  if (!after) return [];
  const code = after.code;
  const notices = [];
  // Desafio direto: a sala nasce com convite → avisa o convidado.
  if (!before && after.status === "waiting" && after.invite?.uid)
    notices.push({
      uid: after.invite.uid,
      kind: "challenge",
      code,
      rival: nameOf(after.host),
    });
  // O convidado recusou → avisa quem desafiou.
  if (
    before?.status === "waiting" &&
    after.status === "abandoned" &&
    after.endedBy === ROOM_DECLINED &&
    after.invite
  )
    notices.push({
      uid: after.host?.uid,
      kind: "declined",
      code,
      rival: after.invite.name?.trim() || "?",
    });
  // Alguém entrou na sala de quem pediu "me avise quando alguém entrar" (procura, sem convite).
  if (
    before?.status === "waiting" &&
    after.status === "playing" &&
    !before.invite &&
    before.source === "busca" &&
    after.guest?.uid
  )
    notices.push({
      uid: after.host?.uid,
      kind: "joined",
      code,
      rival: nameOf(after.guest),
    });
  const add = (uid, kind, extra = {}) => {
    if (!uid) return;
    notices.push({
      uid,
      kind,
      code,
      rival: nameOf(otherOf(after, uid)),
      ...extra,
    });
  };
  if (
    before?.status === "playing" &&
    after.status === "playing" &&
    (after.rev ?? 0) > (before.rev ?? 0)
  )
    add(turnUid(after), "turn");
  if (before?.status === "playing" && after.status === "finished") {
    // Quem estava na vez fez a jogada final; avisa o outro.
    const last = turnUid(before);
    const other = otherOf(after, last)?.uid;
    if (other) add(other, "finished", { result: resultOf(after, other) });
  }
  if (
    before?.status === "playing" &&
    after.status === "abandoned" &&
    after.endedBy === ROOM_TIMEOUT &&
    after.left
  ) {
    add(otherOf(after, after.left)?.uid, "timeoutWin");
    add(after.left, "timeoutLoss");
  }
  return notices;
}

/**
 * O que muda na lista de desafios recebidos (`challenges/{uid}/{código}`) quando a sala muda: entra
 * quando a sala com convite nasce; sai quando ela deixa de esperar (aceito, recusado, expirado ou
 * apagado).
 */
export function challengeIndex(before, after) {
  const was =
    before?.status === "waiting" && before.invite?.uid ? before : null;
  if (!was && !before && after?.status === "waiting" && after.invite?.uid)
    return {
      add: {
        uid: after.invite.uid,
        code: after.code,
        entry: {
          from: after.host?.uid ?? "",
          name: nameOf(after.host),
          avatar: after.host?.avatar ?? "jogador",
          ...(after.host?.frame ? { frame: after.host.frame } : {}),
          // Construtor de Palavras: o card do desafio mostra a modalidade e abre a tela certa.
          ...(after.mode === "builder"
            ? { mode: "builder", preset: after.preset ?? "normal" }
            : {}),
          at: after.createdAt ?? 0,
        },
      },
    };
  if (was && after?.status !== "waiting")
    return { remove: { uid: was.invite.uid, code: was.code } };
  return {};
}

const TEXTS = {
  pt: {
    leaguePassed: (n) => ({
      title: `${n} passou você na liga!`,
      body: "Jogue uma partida para recuperar sua posição.",
    }),
    turn: (n) => ({
      title: "Sua vez no WordQuest!",
      body: `${n} jogou. Faça sua jogada (você tem 48 h).`,
    }),
    remind: (n) => ({
      title: "Não perca a partida!",
      body: `Faltam menos de 12 h para sua jogada contra ${n}.`,
    }),
    finished: (n, r) => ({
      title:
        r === "win"
          ? "Você venceu!"
          : r === "draw"
            ? "Empate!"
            : "Partida encerrada",
      body:
        r === "win"
          ? `A partida contra ${n} terminou: vitória sua!`
          : r === "draw"
            ? `A partida contra ${n} terminou empatada.`
            : `${n} venceu a partida. Que tal a revanche?`,
    }),
    timeoutWin: (n) => ({
      title: "Vitória!",
      body: `${n} não jogou em 48 h. A vitória é sua.`,
    }),
    timeoutLoss: (n) => ({
      title: "Partida encerrada",
      body: `Você não jogou em 48 h e a vitória ficou com ${n}.`,
    }),
    joined: (n) => ({
      title: `${n} entrou no seu duelo!`,
      body: "A partida começou. Avisamos quando for a sua vez.",
    }),
    challenge: (n) => ({
      title: `${n} te desafiou para um duelo!`,
      body: "Toque para aceitar. O desafio vale por 48 h.",
    }),
    declined: (n) => ({
      title: "Desafio recusado",
      body: `${n} não aceitou o duelo desta vez.`,
    }),
    friendRequest: (n) => ({
      title: `${n} quer ser seu amigo no WordQuest`,
      body: "Toque para responder.",
    }),
    friendAccepted: (n) => ({
      title: `${n} aceitou seu pedido de amizade!`,
      body: "Agora vocês podem se desafiar direto pelo perfil.",
    }),
    gift: (n) => ({
      title: `${n} te mandou um presente! 🎁`,
      body: "Toque para abrir.",
    }),
    seasonGift: () => ({
      title: "Presente de Natal pra você! 🎄",
      body: "Ganhe a moldura Guirlanda de Natal. Toque para abrir.",
    }),
    // Resultado do ranking do desafio de ontem (`result`: { rank, size, coins }).
    dailyRank: (_, r) => ({
      title: r.coins
        ? `Você ficou em ${r.rank}º no desafio de ontem! 🏆`
        : `Você ficou em ${r.rank}º de ${r.size} no desafio de ontem`,
      body: r.coins
        ? `+${r.coins} moedas te esperam. O desafio de hoje já começou!`
        : "O desafio de hoje já começou. Bora subir no ranking?",
    }),
  },
  en: {
    leaguePassed: (n) => ({
      title: `${n} passed you in the league!`,
      body: "Play a match to win your spot back.",
    }),
    turn: (n) => ({
      title: "Your turn in WordQuest!",
      body: `${n} played. Make your move (you have 48 h).`,
    }),
    remind: (n) => ({
      title: "Don't lose the match!",
      body: `Less than 12 h left for your move against ${n}.`,
    }),
    finished: (n, r) => ({
      title:
        r === "win" ? "You won!" : r === "draw" ? "It's a draw!" : "Match over",
      body:
        r === "win"
          ? `Your match against ${n} is over: you won!`
          : r === "draw"
            ? `Your match against ${n} ended in a draw.`
            : `${n} won the match. Rematch?`,
    }),
    timeoutWin: (n) => ({
      title: "Victory!",
      body: `${n} didn't play within 48 h. The win is yours.`,
    }),
    timeoutLoss: (n) => ({
      title: "Match over",
      body: `You didn't play within 48 h, so ${n} took the win.`,
    }),
    joined: (n) => ({
      title: `${n} joined your duel!`,
      body: "The match has started. We'll let you know when it's your turn.",
    }),
    challenge: (n) => ({
      title: `${n} challenged you to a duel!`,
      body: "Tap to accept. The challenge lasts 48 h.",
    }),
    declined: (n) => ({
      title: "Challenge declined",
      body: `${n} didn't accept the duel this time.`,
    }),
    friendRequest: (n) => ({
      title: `${n} wants to be your friend on WordQuest`,
      body: "Tap to answer.",
    }),
    friendAccepted: (n) => ({
      title: `${n} accepted your friend request!`,
      body: "Now you can challenge each other right from the profile.",
    }),
    gift: (n) => ({
      title: `${n} sent you a gift! 🎁`,
      body: "Tap to open it.",
    }),
    seasonGift: () => ({
      title: "A Christmas gift for you! 🎄",
      body: "Get the Christmas wreath frame. Tap to open.",
    }),
    dailyRank: (_, r) => ({
      title: r.coins
        ? `You placed #${r.rank} in yesterday's challenge! 🏆`
        : `You placed #${r.rank} of ${r.size} in yesterday's challenge`,
      body: r.coins
        ? `+${r.coins} coins are waiting. Today's challenge is live!`
        : "Today's challenge is live. Ready to climb the ranking?",
    }),
  },
  es: {
    leaguePassed: (n) => ({
      title: `¡${n} te pasó en la liga!`,
      body: "Juega una partida para recuperar tu lugar.",
    }),
    turn: (n) => ({
      title: "¡Tu turno en WordQuest!",
      body: `${n} ya jugó. Haz tu jugada (tienes 48 h).`,
    }),
    remind: (n) => ({
      title: "¡No pierdas la partida!",
      body: `Te quedan menos de 12 h para jugar contra ${n}.`,
    }),
    finished: (n, r) => ({
      title:
        r === "win"
          ? "¡Ganaste!"
          : r === "draw"
            ? "¡Empate!"
            : "Partida terminada",
      body:
        r === "win"
          ? `Terminó la partida contra ${n}: ¡ganaste tú!`
          : r === "draw"
            ? `La partida contra ${n} terminó en empate.`
            : `${n} ganó la partida. ¿Vamos por la revancha?`,
    }),
    timeoutWin: (n) => ({
      title: "¡Victoria!",
      body: `${n} no jugó en 48 h. La victoria es tuya.`,
    }),
    timeoutLoss: (n) => ({
      title: "Partida terminada",
      body: `No jugaste en 48 h y la victoria fue para ${n}.`,
    }),
    joined: (n) => ({
      title: `¡${n} entró en tu duelo!`,
      body: "La partida empezó. Te avisamos cuando sea tu turno.",
    }),
    challenge: (n) => ({
      title: `¡${n} te retó a un duelo!`,
      body: "Toca para aceptar. El reto dura 48 h.",
    }),
    declined: (n) => ({
      title: "Reto rechazado",
      body: `${n} no aceptó el duelo esta vez.`,
    }),
    friendRequest: (n) => ({
      title: `${n} quiere ser tu amigo en WordQuest`,
      body: "Toca para responder.",
    }),
    friendAccepted: (n) => ({
      title: `¡${n} aceptó tu solicitud de amistad!`,
      body: "Ahora pueden retarse directo desde el perfil.",
    }),
    gift: (n) => ({
      title: `¡${n} te envió un regalo! 🎁`,
      body: "Toca para abrirlo.",
    }),
    seasonGift: () => ({
      title: "¡Un regalo de Navidad para ti! 🎄",
      body: "Llévate el marco Corona navideña. Toca para abrirlo.",
    }),
    dailyRank: (_, r) => ({
      title: r.coins
        ? `¡Quedaste en el puesto ${r.rank} del desafío de ayer! 🏆`
        : `Quedaste en el puesto ${r.rank} de ${r.size} en el desafío de ayer`,
      body: r.coins
        ? `+${r.coins} monedas te esperan. ¡El desafío de hoy ya empezó!`
        : "El desafío de hoy ya empezó. ¿Subimos en el ranking?",
    }),
  },
  fr: {
    leaguePassed: (n) => ({
      title: `${n} t'a dépassé dans la ligue\u00a0!`,
      body: "Joue une partie pour reprendre ta place.",
    }),
    turn: (n) => ({
      title: "À toi de jouer dans WordQuest\u00a0!",
      body: `${n} a joué. Joue ton coup (tu as 48\u00a0h).`,
    }),
    remind: (n) => ({
      title: "Ne perds pas la partie\u00a0!",
      body: `Il te reste moins de 12\u00a0h pour jouer contre ${n}.`,
    }),
    finished: (n, r) => ({
      title:
        r === "win"
          ? "Tu as gagné\u00a0!"
          : r === "draw"
            ? "Égalité\u00a0!"
            : "Partie terminée",
      body:
        r === "win"
          ? `Ta partie contre ${n} est terminée\u00a0: tu as gagné\u00a0!`
          : r === "draw"
            ? `Ta partie contre ${n} s'est terminée sur une égalité.`
            : `${n} a gagné la partie. On prend la revanche\u00a0?`,
    }),
    timeoutWin: (n) => ({
      title: "Victoire\u00a0!",
      body: `${n} n'a pas joué en 48\u00a0h. La victoire est à toi.`,
    }),
    timeoutLoss: (n) => ({
      title: "Partie terminée",
      body: `Tu n'as pas joué en 48\u00a0h et la victoire revient à ${n}.`,
    }),
    joined: (n) => ({
      title: `${n} a rejoint ton duel\u00a0!`,
      body: "La partie a commencé. On te prévient quand ce sera ton tour.",
    }),
    challenge: (n) => ({
      title: `${n} te défie en duel\u00a0!`,
      body: "Touche pour accepter. Le défi dure 48\u00a0h.",
    }),
    declined: (n) => ({
      title: "Défi refusé",
      body: `${n} n'a pas accepté le duel cette fois.`,
    }),
    friendRequest: (n) => ({
      title: `${n} veut être ton ami sur WordQuest`,
      body: "Touche pour répondre.",
    }),
    friendAccepted: (n) => ({
      title: `${n} a accepté ta demande d'ami\u00a0!`,
      body: "Vous pouvez maintenant vous défier depuis le profil.",
    }),
    gift: (n) => ({
      title: `${n} t'a envoyé un cadeau\u00a0! 🎁`,
      body: "Touche pour l'ouvrir.",
    }),
    seasonGift: () => ({
      title: "Un cadeau de Noël pour toi\u00a0! 🎄",
      body: "Reçois le cadre Couronne de Noël. Touche pour l'ouvrir.",
    }),
    dailyRank: (_, r) => ({
      title: r.coins
        ? `Tu as fini ${r.rank === 1 ? "1er" : `${r.rank}e`} au défi d'hier\u00a0! 🏆`
        : `Tu as fini ${r.rank === 1 ? "1er" : `${r.rank}e`} sur ${r.size} au défi d'hier`,
      body: r.coins
        ? `+${r.coins} pièces t'attendent. Le défi du jour a commencé\u00a0!`
        : "Le défi du jour a commencé. On grimpe au classement\u00a0?",
    }),
  },
};
/** Título e texto do aviso no idioma do aparelho (o gravado com o token). */
/**
 * Imagem grande do aviso (Android, ao expandir), por tipo. Fica no Hosting e vai ao ar com a
 * atualização ao vivo; enquanto não estiver lá, o aviso sai sem imagem.
 */
const NOTICE_IMAGES = {
  joined: "https://wordquest-online.web.app/art/push/duelo-entrou-v1.jpg",
};
export const imageFor = (kind) => NOTICE_IMAGES[kind];

/** Idioma do aviso (o gravado com o token do aparelho); um desconhecido vira português. */
export const PUSH_LANGS = ["pt", "en", "es", "fr"];
export const pushLangOf = (lang) => (PUSH_LANGS.includes(lang) ? lang : "pt");

/**
 * Parte do iPhone de um aviso: com som, e um aviso novo da mesma partida (ou do mesmo aviso geral)
 * troca o anterior, como a `tag` do Android. A Apple aceita no máximo 64 bytes nesse código.
 */
export const apnsFor = (code) => ({
  headers: {
    "apns-priority": "10",
    ...(code && { "apns-collapse-id": String(code).slice(0, 64) }),
  },
  payload: { aps: { sound: "default" } },
});

export function messageFor(notice, lang) {
  const t = TEXTS[pushLangOf(lang)];
  return t[notice.kind](notice.rival, notice.result);
}

/** Rotas que um aviso para todos pode abrir (as mesmas que o app aceita num toque de push). */
const BROADCAST_ROUTES = new Set(["/", LEAGUE_ROUTE, FRIENDS_ROUTE]);
const shortText = (v, max) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;

/**
 * O aviso para todos gravado em `broadcasts/<id>`. Com `title` e `body` por idioma ({ pt, es, en, fr })
 * é um aviso livre (ex.: "último dia da liga"); sem eles, é o presente do jogo (texto fixo). No aviso
 * livre, idioma sem texto não recebe nada (`null`: ex.: madrugada na Índia); rota fora da lista volta
 * para a tela inicial.
 */
export function broadcastMessage(value, lang) {
  const l = pushLangOf(lang);
  const v = value && typeof value === "object" ? value : {};
  const pick = (field, max) =>
    v[field] && typeof v[field] === "object"
      ? shortText(v[field][l], max)
      : undefined;
  const custom = !!v.title || !!v.body;
  const title = pick("title", 80);
  const body = pick("body", 200);
  if (custom && (!title || !body)) return null;
  if (!custom)
    return {
      ...messageFor({ kind: "seasonGift" }, l),
      route: SEASON_GIFT_ROUTE,
      kind: "seasonGift",
    };
  return {
    title,
    body,
    route: BROADCAST_ROUTES.has(v.route) ? v.route : "/",
    kind: shortText(v.kind, 30) ?? "broadcast",
  };
}

/**
 * Título e texto da notificação de uma mensagem da equipe (`teamMessages/{uid}/{id}`); sem um
 * deles, `null` (não avisa). O cartão no app mostra o texto inteiro; a notificação corta.
 */
export function teamMessageText(value) {
  const v = value && typeof value === "object" ? value : {};
  const title = shortText(v.title, 80);
  const body = shortText(v.body, 200);
  return title && body ? { title, body } : null;
}

/**
 * O que a checagem de hora em hora faz com uma sala: encerrar por prazo (quem está na vez perde),
 * encerrar a espera sem ninguém, lembrar quem está na vez (uma vez por jogada) ou nada.
 */
export function sweepAction(room, now, remindedRev) {
  if (!room) return { kind: "none" };
  const last = room.updatedAt ?? room.createdAt;
  if (last === undefined) return { kind: "none" };
  if (room.status === "waiting")
    return now - last > ROOM_EXPIRE_MS ? { kind: "expire" } : { kind: "none" };
  if (room.status !== "playing") return { kind: "none" };
  const loser = turnUid(room);
  if (!loser) return { kind: "none" };
  const deadline = last + TURN_DEADLINE_MS;
  if (now > deadline) return { kind: "timeout", loser };
  if (deadline - now <= REMIND_BEFORE_MS && remindedRev !== room.rev)
    return {
      kind: "remind",
      notice: {
        uid: loser,
        kind: "remind",
        code: room.code,
        rival: nameOf(otherOf(room, loser)),
      },
    };
  return { kind: "none" };
}

/** Chave do token no banco (o token pode ter caracteres que o banco não aceita em chave). */
export const tokenKey = (token) =>
  token.replace(/[.#$[\]/]/g, "_").slice(0, 700);
export { seatOf };
