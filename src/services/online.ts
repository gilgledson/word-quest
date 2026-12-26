/**
 * Servidor do duelo ao vivo. O jogo só conversa com a interface `OnlineBackend`; a implementação
 * de verdade usa o Firebase (Realtime Database + login anônimo) e é baixada só quando o jogador
 * abre o modo online. Trocar de servidor depois (uma VPS, por exemplo) é escrever outra
 * implementação desta interface.
 */
import type { ChatLine } from "../game/duelChat";
import {
  ROOM_DECLINED,
  ROOM_EXPIRED,
  guestStarts,
  isLive,
  type OnlineRoom,
  type OnlineSeat,
} from "../game/online";
import type { LobbyEntry } from "../game/matchmaking";
import { onlineText as T } from "../i18n/online";
import type { GiftContent } from "../game/gifts";
import { onlineConfigured } from "./firebaseConfig";
import { isIos } from "./ios";

export type JoinResult =
  | { ok: true; room: OnlineRoom }
  | { ok: false; reason: "missing" | "full" | "over" | "invite" };

/** Desafio recebido (`challenges/{uid}/{código}`, gravado pela Function quando a sala nasce). */
export interface Challenge {
  code: string;
  from: string;
  name: string;
  avatar: string;
  frame?: string;
  /** Desafio do Construtor de Palavras (sem: Palavras Cruzadas, como os antigos). */
  mode?: "builder";
  preset?: string;
  at: number;
}

/**
 * Um jogador na lista de amigos ou num pedido de amizade (`friends/{eu}/{uid}` e
 * `friendRequests/{eu}/{uid}`): o que aparece na lista, sem precisar ler o perfil.
 */
export interface FriendEntry {
  uid: string;
  name: string;
  avatar: string;
  frame?: string;
  at: number;
}
/**
 * Presente recebido de um amigo (`gifts/{eu}/{id}`): quem mandou, como aparece, e o conteúdo (veio
 * de outro aparelho: confira com `isValidGift` antes de usar).
 */
export interface Gift extends GiftContent {
  id: string;
  from: string;
  name: string;
  avatar: string;
  frame?: string;
  at: number;
}
/**
 * Mensagem da equipe para um jogador (`teamMessages/{eu}/{id}`), gravada pelo dono do jogo pelo
 * Firebase CLI (ex.: resposta a uma sugestão). Só o jogador lê; fechar apaga.
 */
export interface TeamMessage {
  id: string;
  title: string;
  body: string;
  at: number;
}
/**
 * Mensagem da equipe como veio do banco: título e texto obrigatórios (cortados em 80 e 600
 * caracteres); sem eles, `null` (não aparece).
 */
export function teamMessageOf(id: string, raw: unknown): TeamMessage | null {
  const v =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const text = (x: unknown, max: number) =>
    typeof x === "string" && x.trim() ? x.trim().slice(0, max) : "";
  const title = text(v.title, 80);
  const body = text(v.body, 600);
  if (!title || !body) return null;
  return { id, title, body, at: typeof v.at === "number" ? v.at : 0 };
}
/** Motivos de denúncia (as regras do banco só aceitam estes). */
export const REPORT_REASONS = ["name", "harass", "cheat", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export interface PlayerReport {
  reason: ReportReason;
  /** Nome que o denunciado usava (ele pode trocar depois). */
  name: string;
  from: "profile" | "duel";
}
/** Jogador bloqueado por este (`blocks/{eu}/{ele}`). */
export interface BlockedEntry {
  uid: string;
  name: string;
  at: number;
}
/** Situação da amizade com outro jogador, do ponto de vista de quem pergunta. */
export type FriendStatus = "friend" | "sent" | "received" | "none";

export interface OnlineBackend {
  /** Identidade anônima deste aparelho no servidor. */
  uid(): Promise<string>;
  /** Cria a sala; devolve false se o código já existe. */
  create(room: OnlineRoom): Promise<boolean>;
  /** Lê a sala sem entrar nela (para o convidado ver as regras antes). */
  peek(code: string): Promise<OnlineRoom | null>;
  /** Entra como convidado (ou volta para uma sala de que já faz parte). */
  join(code: string, me: OnlineSeat): Promise<JoinResult>;
  /** Acompanha a sala; `null` quando ela não existe. Devolve como parar. */
  watch(code: string, onRoom: (room: OnlineRoom | null) => void): () => void;
  /**
   * Acompanha só o resumo da sala (`roomInfo`, centenas de bytes): situação, jogadores, vez e placar,
   * sem a grade e sem o estado inteiro. Para a lista "Minhas partidas"; a tela da partida usa `watch`.
   */
  watchInfo?(
    code: string,
    onRoom: (room: OnlineRoom | null) => void,
  ): () => void;
  /**
   * Grava a jogada `room.rev`. Só vale se a sala ainda está na jogada anterior: dois envios ao
   * mesmo tempo não se atropelam. Devolve se gravou.
   */
  play(room: OnlineRoom): Promise<boolean>;
  /** Encerra a partida porque `uid` saiu; `by` é quem encerrou (padrão: o próprio `uid`). */
  abandon(code: string, uid: string, by?: string): Promise<void>;
  /** Encerra uma sala que ficou parada (ver `isExpired`), sem vencedor. Só se ainda estiver aberta. */
  expire(code: string): Promise<void>;
  /**
   * Marca este jogador como conectado e avisa quando a lista de conectados muda. O servidor
   * desmarca sozinho se a conexão cair. Devolve como parar.
   */
  presence(
    code: string,
    uid: string,
    onOnline: (uids: string[]) => void,
  ): () => void;
  /** Manda uma mensagem rápida (id de game/duelChat) na sala: fica como a última deste jogador. */
  say?(code: string, uid: string, m: string): Promise<void>;
  /** Acompanha a última mensagem de cada jogador da sala (uid → mensagem). Devolve como parar. */
  hear?(
    code: string,
    onChat: (lines: Record<string, ChatLine>) => void,
  ): () => void;
  /**
   * Salas públicas esperando oponente num idioma ("Procurar oponente"). `wait`: a lista de quem
   * pediu "me avise quando alguém entrar" (`lobbyWait`), em vez da procura ao vivo (`lobby`).
   */
  lobby(lang: string, wait?: boolean): Promise<LobbyEntry[]>;
  /**
   * Grava o token de notificação deste aparelho (`push/<uid>`), com o idioma dos avisos: as Cloud
   * Functions avisam "é sua vez" por ele (ver functions/index.js).
   */
  savePushToken(token: string, lang: string): Promise<void>;
  /** Põe a sala na lista pública do idioma. */
  list(lang: string, entry: LobbyEntry, wait?: boolean): Promise<void>;
  /** Tira a sala da lista pública (quem entrou, quem desistiu ou uma esquecida). */
  unlist(lang: string, code: string, wait?: boolean): Promise<void>;
  /**
   * Apaga a sala de quem desistiu de esperar, só se ninguém entrou nela. Devolve false quando
   * alguém acabou de entrar (a partida começa).
   */
  withdraw(code: string): Promise<boolean>;
  /** Recusa um desafio: encerra a sala sem vencedor e tira o desafio da lista. */
  decline?(code: string): Promise<void>;
  /** Acompanha os desafios recebidos por `uid`. Devolve como parar. */
  challenges?(uid: string, onList: (list: Challenge[]) => void): () => void;
  /** Pede amizade a `to` (`friendRequests/{to}/{eu}`); a Function avisa o outro. */
  askFriend?(to: string, me: Omit<FriendEntry, "uid" | "at">): Promise<void>;
  /**
   * Responde a um pedido recebido. Aceitar grava `friends/{eu}/{de}`; a Function grava o outro lado
   * e apaga os pedidos. Recusar só apaga o pedido.
   */
  answerFriend?(
    from: FriendEntry,
    accept: boolean,
    /** Quem aceita, como aparece para o outro (o servidor usa o perfil público). */
    me?: Omit<FriendEntry, "uid" | "at">,
  ): Promise<void>;
  /** Desfaz a amizade (a Function apaga o outro lado). */
  unfriend?(other: string): Promise<void>;
  /** Amizade com `other`: amigos, pedido enviado, pedido recebido ou nada. */
  friendStatus?(other: string): Promise<FriendStatus>;
  /** Acompanha os pedidos de amizade recebidos por `uid`. Devolve como parar. */
  friendRequests?(
    uid: string,
    onList: (list: FriendEntry[]) => void,
  ): () => void;
  /** Acompanha a lista de amigos de `uid`. Devolve como parar. */
  friends?(uid: string, onList: (list: FriendEntry[]) => void): () => void;
  /**
   * Manda um presente para o jogador `to` (amigo ou não; o banco exige que ele tenha perfil público).
   * A Function avisa.
   */
  sendGift?(
    to: string,
    gift: GiftContent,
    me: Omit<FriendEntry, "uid" | "at">,
  ): Promise<void>;
  /** Acompanha os presentes recebidos por `uid`. Devolve como parar. */
  gifts?(uid: string, onList: (list: Gift[]) => void): () => void;
  /**
   * Abre (apaga) o presente `id` da caixa. Devolve false se ele já tinha sido aberto (em outro
   * aparelho, por exemplo): aí não se credita de novo.
   */
  claimGift?(id: string): Promise<boolean>;
  /** Acompanha as mensagens da equipe para `uid`. Devolve como parar. */
  teamMessages?(uid: string, onList: (list: TeamMessage[]) => void): () => void;
  /** Fecha (apaga) a mensagem da equipe `id`. */
  dismissTeamMessage?(id: string): Promise<void>;
  /**
   * Bloqueia `other` e desfaz a amizade e os pedidos entre os dois. As regras do banco passam a
   * recusar convite, entrada na sala, pedido de amizade e presente entre eles.
   */
  block?(other: string, name: string): Promise<void>;
  unblock?(other: string): Promise<void>;
  /** Acompanha quem `uid` bloqueou (só chama quando a leitura deu certo). Devolve como parar. */
  blocks?(uid: string, onList: (list: BlockedEntry[]) => void): () => void;
  /** Denuncia `other` à equipe (uma linha por par: a nova troca a antiga). */
  report?(other: string, row: PlayerReport): Promise<void>;
}

let backend: Promise<OnlineBackend> | undefined;
let faked = false;
/** O modo online pode ser usado neste build (há servidor configurado). */
export const onlineAvailable = () => faked || onlineConfigured;
/** O servidor em uso (carregado na primeira chamada). */
export const onlineBackend = () =>
  (backend ??= import("./onlineFirebase").then((m) => m.firebaseBackend()));
/** Só para testes: troca o servidor por um de mentira. */
export const setOnlineBackend = (fake: OnlineBackend | undefined) => {
  faked = !!fake;
  backend = fake ? Promise.resolve(fake) : undefined;
};

/**
 * O servidor recusou este aparelho porque a verificação do App Check falhou (ou o app é de uma
 * versão sem ela). Só aparece com o bloqueio ligado no console.
 */
export class UnverifiedError extends Error {
  constructor(readonly native: boolean) {
    super("app-check");
  }
}

/** O que dizer ao jogador quando o duelo ao vivo falha. */
export function onlineErrorText(error: unknown) {
  if (error instanceof UnverifiedError)
    return !error.native
      ? T.unverifiedBrowser
      : isIos()
        ? T.updateAppIos
        : T.updateApp;
  return T.unavailable;
}

/** Servidor em memória: dois "aparelhos" na mesma página. Usado nos testes. */
export function memoryBackend() {
  const rooms = new Map<string, OnlineRoom>();
  const lobbies = new Map<string, Map<string, LobbyEntry>>();
  const lobbyOf = (lang: string, wait = false) => {
    const key = wait ? `wait:${lang}` : lang;
    if (!lobbies.has(key)) lobbies.set(key, new Map());
    return lobbies.get(key)!;
  };
  const online = new Map<string, Set<string>>();
  /** Tokens de notificação gravados (token → idioma). */
  const pushTokens = new Map<string, string>();
  const roomWatchers = new Map<string, Set<(r: OnlineRoom | null) => void>>();
  /** Desafios recebidos (uid → código → desafio), como a Function grava. */
  const inbox = new Map<string, Map<string, Challenge>>();
  const inboxWatchers = new Map<string, Set<(l: Challenge[]) => void>>();
  const tellInbox = (uid: string) =>
    inboxWatchers
      .get(uid)
      ?.forEach((w) => w(copy([...(inbox.get(uid)?.values() ?? [])])));
  const dropChallenge = (room: OnlineRoom) => {
    if (!room.invite) return;
    inbox.get(room.invite.uid)?.delete(room.code);
    tellInbox(room.invite.uid);
  };
  /** Pedidos (para → de → pedido) e amizades (eu → amigo → amigo), como o banco e a Function. */
  const requests = new Map<string, Map<string, FriendEntry>>();
  const friendships = new Map<string, Map<string, FriendEntry>>();
  const listWatchers = new Map<string, Set<(l: FriendEntry[]) => void>>();
  const boxOf = (m: Map<string, Map<string, FriendEntry>>, uid: string) => {
    if (!m.has(uid)) m.set(uid, new Map());
    return m.get(uid)!;
  };
  const tellList = (kind: "req" | "fr", uid: string) =>
    listWatchers
      .get(`${kind}:${uid}`)
      ?.forEach((w) =>
        w(
          copy([
            ...boxOf(kind === "req" ? requests : friendships, uid).values(),
          ]),
        ),
      );
  const watchList = (
    kind: "req" | "fr",
    uid: string,
    onList: (l: FriendEntry[]) => void,
  ) => {
    const key = `${kind}:${uid}`;
    const set = listWatchers.get(key) ?? new Set();
    listWatchers.set(key, set);
    set.add(onList);
    queueMicrotask(() => tellList(kind, uid));
    return () => set.delete(onList);
  };
  /** Presentes (para → id → presente), como o banco. */
  const giftBoxes = new Map<string, Map<string, Gift>>();
  const giftWatchers = new Map<string, Set<(l: Gift[]) => void>>();
  const giftBox = (uid: string) => {
    if (!giftBoxes.has(uid)) giftBoxes.set(uid, new Map());
    return giftBoxes.get(uid)!;
  };
  const tellGifts = (uid: string) =>
    giftWatchers.get(uid)?.forEach((w) => w(copy([...giftBox(uid).values()])));
  let giftSeq = 0;
  /** Mensagens da equipe (para → id → mensagem), como o banco. */
  const teamBoxes = new Map<string, Map<string, TeamMessage>>();
  const teamWatchers = new Map<string, Set<(l: TeamMessage[]) => void>>();
  const teamBox = (uid: string) => {
    if (!teamBoxes.has(uid)) teamBoxes.set(uid, new Map());
    return teamBoxes.get(uid)!;
  };
  const tellTeam = (uid: string) =>
    teamWatchers.get(uid)?.forEach((w) => w(copy([...teamBox(uid).values()])));
  /** O que o dono grava pelo Firebase CLI. */
  const sendTeamMessage = (to: string, m: TeamMessage) => {
    teamBox(to).set(m.id, copy(m));
    tellTeam(to);
  };
  /** Bloqueios (quem → bloqueado) e denúncias (denunciado → quem), como o banco. */
  const blocked = new Map<string, Map<string, BlockedEntry>>();
  const blockWatchers = new Map<string, Set<(l: BlockedEntry[]) => void>>();
  const reports = new Map<string, Map<string, PlayerReport>>();
  const mapOf = <T>(all: Map<string, Map<string, T>>, uid: string) => {
    if (!all.has(uid)) all.set(uid, new Map());
    return all.get(uid)!;
  };
  const tellBlocks = (uid: string) =>
    blockWatchers
      .get(uid)
      ?.forEach((w) => w(copy([...mapOf(blocked, uid).values()])));
  /** A regra do banco: nada entre dois jogadores em que um bloqueou o outro. */
  const refuseBlocked = (a: string, b?: string) => {
    if (b && (mapOf(blocked, a).has(b) || mapOf(blocked, b).has(a)))
      throw new Error("PERMISSION_DENIED");
  };
  const presenceWatchers = new Map<string, Set<(u: string[]) => void>>();
  const chats = new Map<string, Record<string, ChatLine>>();
  const chatWatchers = new Map<
    string,
    Set<(lines: Record<string, ChatLine>) => void>
  >();
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  const tell = (code: string) =>
    roomWatchers
      .get(code)
      ?.forEach((w) => w(rooms.has(code) ? copy(rooms.get(code)!) : null));
  const tellPresence = (code: string) =>
    presenceWatchers
      .get(code)
      ?.forEach((w) => w([...(online.get(code) ?? [])]));
  const as = (uid: string): OnlineBackend => ({
    uid: async () => uid,
    async create(room) {
      if (rooms.has(room.code)) return false;
      refuseBlocked(uid, room.invite?.uid);
      const now = Date.now();
      rooms.set(room.code, { createdAt: now, updatedAt: now, ...copy(room) });
      if (room.invite) {
        const box = inbox.get(room.invite.uid) ?? new Map();
        inbox.set(room.invite.uid, box);
        box.set(room.code, {
          code: room.code,
          from: room.host.uid,
          name: room.host.name,
          avatar: room.host.avatar,
          ...(room.host.frame ? { frame: room.host.frame } : {}),
          at: now,
        });
        tellInbox(room.invite.uid);
      }
      tell(room.code);
      return true;
    },
    async peek(code) {
      return rooms.has(code) ? copy(rooms.get(code)!) : null;
    },
    async join(code, me) {
      const room = rooms.get(code);
      if (!room) return { ok: false, reason: "missing" };
      if (room.host.uid !== me.uid && room.guest?.uid !== me.uid) {
        if (room.guest) return { ok: false, reason: "full" };
        if (room.status !== "waiting") return { ok: false, reason: "over" };
        if (room.invite && room.invite.uid !== me.uid)
          return { ok: false, reason: "invite" };
        room.guest = copy(me);
        dropChallenge(room);
        room.status = "playing";
        room.state = guestStarts(room.state);
        room.updatedAt = Date.now();
        tell(code);
      }
      return { ok: true, room: copy(room) };
    },
    watch(code, onRoom) {
      const set = roomWatchers.get(code) ?? new Set();
      roomWatchers.set(code, set);
      set.add(onRoom);
      queueMicrotask(() =>
        onRoom(rooms.has(code) ? copy(rooms.get(code)!) : null),
      );
      return () => set.delete(onRoom);
    },
    async play(room) {
      const current = rooms.get(room.code);
      if (!current || current.status !== "playing") return false;
      if (current.rev !== room.rev - 1) return false;
      rooms.set(room.code, {
        ...current,
        ...copy(room),
        updatedAt: Date.now(),
      });
      tell(room.code);
      return true;
    },
    async abandon(code, who, by = who) {
      const room = rooms.get(code);
      if (!room || room.status === "finished") return;
      room.status = "abandoned";
      room.left = who;
      room.endedBy = by;
      room.updatedAt = Date.now();
      tell(code);
    },
    async expire(code) {
      const room = rooms.get(code);
      if (!room || !isLive(room)) return;
      room.status = "abandoned";
      delete room.left;
      room.endedBy = ROOM_EXPIRED;
      room.updatedAt = Date.now();
      dropChallenge(room);
      tell(code);
    },
    async decline(code) {
      const room = rooms.get(code);
      if (!room || room.status !== "waiting") return;
      room.status = "abandoned";
      room.endedBy = ROOM_DECLINED;
      room.updatedAt = Date.now();
      dropChallenge(room);
      tell(code);
    },
    challenges(who, onList) {
      const set = inboxWatchers.get(who) ?? new Set();
      inboxWatchers.set(who, set);
      set.add(onList);
      queueMicrotask(() => onList(copy([...(inbox.get(who)?.values() ?? [])])));
      return () => set.delete(onList);
    },
    async askFriend(to, me) {
      if (to === uid || boxOf(friendships, uid).has(to)) return;
      refuseBlocked(uid, to);
      boxOf(requests, to).set(uid, { ...me, uid, at: Date.now() });
      tellList("req", to);
    },
    async answerFriend(from, accept, me) {
      boxOf(requests, uid).delete(from.uid);
      if (accept) {
        // O que a Function faz: os dois lados da amizade e nenhum pedido sobrando.
        const mine = me ?? boxOf(requests, from.uid).get(uid);
        boxOf(requests, from.uid).delete(uid);
        boxOf(friendships, uid).set(from.uid, { ...from, at: Date.now() });
        boxOf(friendships, from.uid).set(uid, {
          uid,
          name: mine?.name ?? "?",
          avatar: mine?.avatar ?? "jogador",
          ...(mine?.frame ? { frame: mine.frame } : {}),
          at: Date.now(),
        });
        tellList("fr", uid);
        tellList("fr", from.uid);
        tellList("req", from.uid);
      }
      tellList("req", uid);
    },
    async unfriend(other) {
      boxOf(friendships, uid).delete(other);
      boxOf(friendships, other).delete(uid);
      tellList("fr", uid);
      tellList("fr", other);
    },
    async friendStatus(other) {
      if (boxOf(friendships, uid).has(other)) return "friend";
      if (boxOf(requests, other).has(uid)) return "sent";
      if (boxOf(requests, uid).has(other)) return "received";
      return "none";
    },
    friendRequests: (who, onList) => watchList("req", who, onList),
    friends: (who, onList) => watchList("fr", who, onList),
    async sendGift(to, gift, me) {
      // A regra do banco: para outro jogador (amigo ou não), nunca para si.
      if (to === uid) throw new Error("PERMISSION_DENIED");
      refuseBlocked(uid, to);
      const id = `presente${++giftSeq}`;
      giftBox(to).set(id, {
        ...copy(gift),
        ...copy(me),
        id,
        from: uid,
        at: Date.now(),
      });
      tellGifts(to);
    },
    gifts(who, onList) {
      const set = giftWatchers.get(who) ?? new Set();
      giftWatchers.set(who, set);
      set.add(onList);
      queueMicrotask(() => onList(copy([...giftBox(who).values()])));
      return () => set.delete(onList);
    },
    async claimGift(id) {
      const had = giftBox(uid).delete(id);
      tellGifts(uid);
      return had;
    },
    teamMessages(who, onList) {
      const set = teamWatchers.get(who) ?? new Set();
      teamWatchers.set(who, set);
      set.add(onList);
      queueMicrotask(() => onList(copy([...teamBox(who).values()])));
      return () => set.delete(onList);
    },
    async dismissTeamMessage(id) {
      teamBox(uid).delete(id);
      tellTeam(uid);
    },
    async block(other, name) {
      mapOf(blocked, uid).set(other, { uid: other, name, at: Date.now() });
      boxOf(friendships, uid).delete(other);
      boxOf(friendships, other).delete(uid);
      boxOf(requests, uid).delete(other);
      boxOf(requests, other).delete(uid);
      for (const who of [uid, other]) {
        tellList("fr", who);
        tellList("req", who);
      }
      tellBlocks(uid);
    },
    async unblock(other) {
      mapOf(blocked, uid).delete(other);
      tellBlocks(uid);
    },
    blocks(who, onList) {
      const set = blockWatchers.get(who) ?? new Set();
      blockWatchers.set(who, set);
      set.add(onList);
      queueMicrotask(() => onList(copy([...mapOf(blocked, who).values()])));
      return () => set.delete(onList);
    },
    async report(other, row) {
      mapOf(reports, other).set(uid, copy(row));
    },
    presence(code, who, onOnline) {
      const here = online.get(code) ?? new Set();
      online.set(code, here);
      here.add(who);
      const set = presenceWatchers.get(code) ?? new Set();
      presenceWatchers.set(code, set);
      set.add(onOnline);
      tellPresence(code);
      return () => {
        here.delete(who);
        set.delete(onOnline);
        tellPresence(code);
      };
    },
    async say(code, who, m) {
      const lines = chats.get(code) ?? {};
      chats.set(code, { ...lines, [who]: { m, at: Date.now() } });
      chatWatchers.get(code)?.forEach((w) => w(copy(chats.get(code)!)));
    },
    hear(code, onChat) {
      const set = chatWatchers.get(code) ?? new Set();
      chatWatchers.set(code, set);
      set.add(onChat);
      queueMicrotask(() => onChat(copy(chats.get(code) ?? {})));
      return () => set.delete(onChat);
    },
    async savePushToken(token, lang) {
      pushTokens.set(token, lang);
    },
    async lobby(lang, wait) {
      return copy([...lobbyOf(lang, wait).values()]);
    },
    async list(lang, entry, wait) {
      lobbyOf(lang, wait).set(entry.code, copy(entry));
    },
    async unlist(lang, code, wait) {
      lobbyOf(lang, wait).delete(code);
    },
    async withdraw(code) {
      const room = rooms.get(code);
      if (room && (room.guest || room.status !== "waiting")) return false;
      rooms.delete(code);
      tell(code);
      return true;
    },
  });
  return {
    as,
    rooms,
    lobbies,
    pushTokens,
    requests,
    friendships,
    gifts: giftBoxes,
    blocked,
    reports,
    sendTeamMessage,
  };
}
