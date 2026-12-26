/**
 * Duelo ao vivo no Firebase: login anônimo + Realtime Database. Cada sala fica em
 * `rooms/<código>`; o estado da partida vai como texto (JSON), porque o banco descarta listas
 * e objetos vazios e a partida depende deles.
 */
import { Capacitor } from "@capacitor/core";
import type { ChatLine } from "../game/duelChat";
import { appCheckWorks } from "./appCheck";
import { firebaseApp } from "./firebaseApp";
import { firebaseUid } from "./firebaseUser";
import type { FirebaseApp } from "firebase/app";
import {
  get,
  getDatabase,
  push,
  onDisconnect,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from "firebase/database";
import {
  ROOM_DECLINED,
  ROOM_EXPIRED,
  guestStarts,
  isLive,
  type OnlineRoom,
  type OnlineSeat,
} from "../game/online";
import { lang as gameLang } from "../i18n";
import type { LobbyEntry } from "../game/matchmaking";
import {
  UnverifiedError,
  type Challenge,
  type FriendEntry,
  type BlockedEntry,
  type Gift,
  type TeamMessage,
  teamMessageOf,
  type JoinResult,
  type OnlineBackend,
} from "./online";

/** Acompanha uma lista `{uid: {name, avatar, frame?, at}}` do banco. */
function entries(
  db: ReturnType<typeof getDatabase>,
  path: string,
  onList: (list: FriendEntry[]) => void,
) {
  return onValue(
    ref(db, path),
    (snap) => {
      const all = (snap.val() ?? {}) as Record<
        string,
        Omit<FriendEntry, "uid">
      >;
      onList(Object.entries(all).map(([uid, e]) => ({ ...e, uid })));
    },
    () => onList([]),
  );
}

interface StoredRoom extends Omit<OnlineRoom, "state" | "grid"> {
  state: string;
  /** A grade em texto (JSON), gravada só ao criar a sala: as jogadas não a reenviam. */
  grid?: string;
  online?: Record<string, true>;
}
const pack = (room: OnlineRoom): StoredRoom => {
  const { state, guest, left, grid: _grid, ...rest } = room;
  return {
    ...rest,
    ...(guest ? { guest } : {}),
    ...(left ? { left } : {}),
    state: JSON.stringify(state),
  };
};
/**
 * A grade chega de novo a cada jogada (a sala inteira); lida uma vez por texto, ela continua o
 * mesmo objeto e a partida não monta o motor de novo.
 */
const grids = new Map<string, OnlineRoom["grid"]>();
const gridOf = (text: string) => {
  if (!grids.has(text)) grids.set(text, JSON.parse(text));
  return grids.get(text);
};
const unpack = (stored: StoredRoom | null): OnlineRoom | null => {
  if (!stored?.state) return null;
  const { online: _online, state, grid, ...rest } = stored;
  return {
    ...rest,
    ...(grid ? { grid: gridOf(grid) } : {}),
    state: JSON.parse(state),
  };
};

/** Resumo da sala gravado pela Function (functions/lib.js, `roomInfoOf`). */
interface RoomInfo extends Omit<
  OnlineRoom,
  "state" | "grid" | "puzzleId" | "themeName"
> {
  turn: "p" | "ai" | null;
  scores?: { p: number; ai: number };
}
/**
 * O resumo no formato de sala que a lista usa: o estado só com a vez, o número e o placar (o
 * suficiente para "sua vez", prazo e resultado). A tela da partida lê a sala inteira.
 */
const fromInfo = ({ turn, scores, ...info }: RoomInfo): OnlineRoom => ({
  ...info,
  puzzleId: "",
  state: {
    rack: [],
    botRack: [],
    owners: {},
    scores: scores ?? { p: 0, ai: 0 },
    versus: { turn: turn ?? "p", rngCount: info.rev },
  } as unknown as OnlineRoom["state"],
});

/**
 * Recusa por falta de App Check (bloqueio ligado no console) vira `UnverifiedError`, para o jogador
 * ler o motivo. O login recusa com um código próprio; o banco só diz "permission denied", então
 * confere se a verificação deste aparelho está falhando.
 */
async function explain(app: FirebaseApp, error: unknown): Promise<unknown> {
  const text = String(
    (error as { code?: string })?.code ?? (error as Error)?.message ?? error,
  ).toLowerCase();
  const native = Capacitor.isNativePlatform();
  if (text.includes("app-check")) return new UnverifiedError(native);
  if (text.includes("permission") && !(await appCheckWorks(app)))
    return new UnverifiedError(native);
  return error;
}

/** A procura ao vivo (`lobby`) ou a lista de quem pediu aviso quando alguém entrar (`lobbyWait`). */
const lobbyPath = (wait?: boolean) => (wait ? "lobbyWait" : "lobby");

export function firebaseBackend(): OnlineBackend {
  const app = firebaseApp();
  const explained =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    (...args: A) =>
      fn(...args).catch(async (e) => {
        throw await explain(app, e);
      });
  const db = getDatabase(app);
  const room = (code: string) => ref(db, `rooms/${code}`);
  const uid = firebaseUid;
  const backend: OnlineBackend = {
    uid,
    async create(data) {
      await uid();
      const result = await runTransaction(room(data.code), (current) =>
        current === null
          ? {
              ...pack(data),
              ...(data.grid ? { grid: JSON.stringify(data.grid) } : {}),
              createdAt: Date.now(),
              updatedAt: Date.now(),
            }
          : undefined,
      );
      return result.committed;
    },
    async peek(code: string) {
      await uid();
      return unpack((await get(room(code))).val());
    },
    async join(code: string, seat: OnlineSeat): Promise<JoinResult> {
      await uid();
      if (!(await get(room(code))).exists())
        return { ok: false, reason: "missing" };
      let reason: "full" | "over" | "invite" | undefined;
      const result = await runTransaction(
        room(code),
        (current: StoredRoom | null) => {
          if (!current) return current;
          reason = undefined;
          if (current.host.uid === seat.uid || current.guest?.uid === seat.uid)
            return current;
          if (current.guest) {
            reason = "full";
            return undefined;
          }
          if (current.status !== "waiting") {
            reason = "over";
            return undefined;
          }
          // Desafio direto: só o convidado entra (as regras do banco também conferem).
          if (current.invite && current.invite.uid !== seat.uid) {
            reason = "invite";
            return undefined;
          }
          return {
            ...current,
            guest: seat,
            status: "playing",
            // Por turnos: quem entra (e está com o jogo aberto agora) joga primeiro.
            state: JSON.stringify(guestStarts(JSON.parse(current.state))),
            updatedAt: Date.now(),
          };
        },
      );
      const joined = unpack(result.snapshot.val());
      if (reason || !joined) return { ok: false, reason: reason ?? "missing" };
      return { ok: true, room: joined };
    },
    watch(code, onRoom) {
      return onValue(room(code), (snap) => onRoom(unpack(snap.val())));
    },
    watchInfo(code, onRoom) {
      let alive = true;
      const stop = onValue(ref(db, `roomInfo/${code}`), (snap) => {
        const info = snap.val() as RoomInfo | null;
        if (info) return onRoom(fromInfo(info));
        // Sem resumo (sala de antes dele, ou que acabou de nascer): lê a sala inteira uma vez.
        void get(room(code))
          .then((full) => alive && onRoom(unpack(full.val())))
          .catch(() => {});
      });
      return () => {
        alive = false;
        stop();
      };
    },
    async play(data) {
      // Só o que a jogada muda: o rival recebe estado, número e situação, sem a grade, o chat e a
      // presença (antes, a sala inteira a cada jogada). As regras do banco só aceitam o estado novo
      // sobre a jogada anterior (`rev` + 1) e com a partida em jogo: dois envios não se atropelam.
      try {
        await update(room(data.code), {
          rev: data.rev,
          state: JSON.stringify(data.state),
          status: data.status,
          updatedAt: Date.now(),
        });
        return true;
      } catch (e) {
        if (
          String((e as Error)?.message ?? e)
            .toLowerCase()
            .includes("permission")
        )
          return false;
        throw e;
      }
    },
    async abandon(code, who, by = who) {
      const snap = await get(room(code));
      const current = snap.val() as StoredRoom | null;
      if (!current || current.status === "finished") return;
      await update(room(code), {
        status: "abandoned",
        left: who,
        endedBy: by,
        updatedAt: Date.now(),
      });
    },
    async expire(code) {
      await uid();
      const current = (await get(room(code))).val() as StoredRoom | null;
      if (!current || !isLive(current)) return;
      await update(room(code), {
        status: "abandoned",
        left: null,
        endedBy: ROOM_EXPIRED,
        updatedAt: Date.now(),
      });
    },
    async say(code, who, m) {
      await set(ref(db, `rooms/${code}/chat/${who}`), { m, at: Date.now() });
    },
    hear(code, onChat) {
      return onValue(
        ref(db, `rooms/${code}/chat`),
        (snap) => onChat((snap.val() as Record<string, ChatLine>) ?? {}),
        () => onChat({}),
      );
    },
    presence(code, who, onOnline) {
      const mine = ref(db, `rooms/${code}/online/${who}`);
      // A cada (re)conexão: o servidor apaga a presença se a conexão cair e ela é gravada de novo.
      // Sem isso, depois de uma queda (app em segundo plano, troca de Wi-Fi para dados) o servidor
      // apagava a presença e ela não voltava: o amigo seguia "sem conexão" mesmo jogando.
      const stopConnected = onValue(ref(db, ".info/connected"), (snap) => {
        if (snap.val() !== true) return;
        void onDisconnect(mine)
          .remove()
          .then(() => set(mine, true))
          .catch(() => {});
      });
      const stop = onValue(ref(db, `rooms/${code}/online`), (snap) =>
        onOnline(Object.keys((snap.val() as Record<string, true>) ?? {})),
      );
      return () => {
        stopConnected();
        stop();
        void onDisconnect(mine)
          .cancel()
          .catch(() => {});
        void remove(mine).catch(() => {});
      };
    },
    async savePushToken(token, lang) {
      const me = await uid();
      // Chave sem os caracteres que o banco não aceita (igual a tokenKey em functions/lib.js).
      const key = token.replace(/[.#$[\]/]/g, "_").slice(0, 700);
      await set(ref(db, `push/${me}/${key}`), { token, lang, at: Date.now() });
    },
    async lobby(lang, wait) {
      await uid();
      const all = (
        await get(ref(db, `${lobbyPath(wait)}/${lang}`))
      ).val() as Record<string, Omit<LobbyEntry, "code">> | null;
      return Object.entries(all ?? {}).map(([code, e]) => ({ ...e, code }));
    },
    async list(lang, { code, ...entry }, wait) {
      await set(ref(db, `${lobbyPath(wait)}/${lang}/${code}`), entry);
    },
    async unlist(lang, code, wait) {
      await remove(ref(db, `${lobbyPath(wait)}/${lang}/${code}`));
    },
    async decline(code) {
      const me = await uid();
      await runTransaction(room(code), (current: StoredRoom | null) =>
        current?.status === "waiting" && current.invite?.uid === me
          ? {
              ...current,
              status: "abandoned",
              endedBy: ROOM_DECLINED,
              updatedAt: Date.now(),
            }
          : undefined,
      );
      // A Function também tira o desafio quando a sala sai da espera; aqui sai na hora.
      await remove(ref(db, `challenges/${me}/${code}`)).catch(() => {});
    },
    challenges(who, onList) {
      return onValue(
        ref(db, `challenges/${who}`),
        (snap) => {
          const all = (snap.val() ?? {}) as Record<
            string,
            Omit<Challenge, "code">
          >;
          onList(Object.entries(all).map(([code, c]) => ({ ...c, code })));
        },
        () => onList([]),
      );
    },
    async askFriend(to, me) {
      const from = await uid();
      if (to === from) return;
      await set(ref(db, `friendRequests/${to}/${from}`), {
        name: me.name,
        avatar: me.avatar,
        ...(me.frame ? { frame: me.frame } : {}),
        at: serverTimestamp(),
      });
    },
    async answerFriend(from, accept) {
      const me = await uid();
      if (accept)
        await set(ref(db, `friends/${me}/${from.uid}`), {
          name: from.name,
          avatar: from.avatar,
          ...(from.frame ? { frame: from.frame } : {}),
          at: serverTimestamp(),
        });
      await remove(ref(db, `friendRequests/${me}/${from.uid}`));
    },
    async unfriend(other) {
      const me = await uid();
      await remove(ref(db, `friends/${me}/${other}`));
    },
    async friendStatus(other) {
      const me = await uid();
      const [friend, sent, received] = await Promise.all([
        get(ref(db, `friends/${me}/${other}`)),
        get(ref(db, `friendRequests/${other}/${me}`)),
        get(ref(db, `friendRequests/${me}/${other}`)),
      ]);
      return friend.exists()
        ? "friend"
        : sent.exists()
          ? "sent"
          : received.exists()
            ? "received"
            : "none";
    },
    friendRequests: (who, onList) =>
      entries(db, `friendRequests/${who}`, onList),
    friends: (who, onList) => entries(db, `friends/${who}`, onList),
    async sendGift(to, gift, me) {
      const from = await uid();
      if (to === from) return;
      await set(push(ref(db, `gifts/${to}`)), {
        from,
        name: me.name,
        avatar: me.avatar,
        ...(me.frame ? { frame: me.frame } : {}),
        kind: gift.kind,
        ...(gift.kind === "coins"
          ? { amount: gift.amount }
          : { item: gift.item }),
        msg: gift.msg,
        at: serverTimestamp(),
      });
    },
    gifts(who, onList) {
      return onValue(
        ref(db, `gifts/${who}`),
        (snap) => {
          const all = (snap.val() ?? {}) as Record<string, Omit<Gift, "id">>;
          onList(Object.entries(all).map(([id, g]) => ({ ...g, id })));
        },
        () => onList([]),
      );
    },
    async claimGift(id) {
      const me = await uid();
      // Na transação: dois aparelhos abrindo o mesmo presente, só um leva.
      const result = await runTransaction(
        ref(db, `gifts/${me}/${id}`),
        (current: unknown) => (current ? null : undefined),
      );
      return result.committed;
    },
    teamMessages(who, onList) {
      return onValue(
        ref(db, `teamMessages/${who}`),
        (snap) => {
          const all = (snap.val() ?? {}) as Record<string, unknown>;
          onList(
            Object.entries(all)
              .map(([id, m]) => teamMessageOf(id, m))
              .filter((m): m is TeamMessage => !!m),
          );
        },
        () => onList([]),
      );
    },
    async dismissTeamMessage(id) {
      const me = await uid();
      await remove(ref(db, `teamMessages/${me}/${id}`));
    },
    async block(other, name) {
      const me = await uid();
      // Tudo junto: ou bloqueia e desfaz a amizade, ou nada muda (a Function apaga o outro lado).
      await update(ref(db), {
        [`blocks/${me}/${other}`]: {
          name: name.slice(0, 30),
          at: serverTimestamp(),
        },
        [`friends/${me}/${other}`]: null,
        [`friendRequests/${me}/${other}`]: null,
        [`friendRequests/${other}/${me}`]: null,
      });
    },
    async unblock(other) {
      const me = await uid();
      await remove(ref(db, `blocks/${me}/${other}`));
    },
    blocks(who, onList) {
      return onValue(
        ref(db, `blocks/${who}`),
        (snap) => {
          const all = (snap.val() ?? {}) as Record<
            string,
            Omit<BlockedEntry, "uid">
          >;
          onList(Object.entries(all).map(([id, e]) => ({ ...e, uid: id })));
        },
        // Sem leitura (sem rede, regra antiga): vale a lista do aparelho.
        () => {},
      );
    },
    async report(other, row) {
      const me = await uid();
      await set(ref(db, `reports/${other}/${me}`), {
        ...row,
        name: row.name.slice(0, 30),
        lang: gameLang(),
        platform: Capacitor.getPlatform(),
        at: serverTimestamp(),
      });
    },
    async withdraw(code) {
      // Na mesma transação: se o convidado entrou neste instante, a sala fica e a partida começa.
      const result = await runTransaction(
        room(code),
        (current: StoredRoom | null) =>
          current?.guest || (current && current.status !== "waiting")
            ? undefined
            : null,
      );
      return result.committed;
    },
  };
  return {
    ...backend,
    uid: explained(backend.uid),
    create: explained(backend.create),
    peek: explained(backend.peek),
    join: explained(backend.join),
  };
}
