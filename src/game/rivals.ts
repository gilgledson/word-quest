/**
 * Rivais recentes: as pessoas com quem o jogador duelou (salas do servidor, nunca o rival do jogo).
 * Ficam só no aparelho, para reencontrar quem aceitava os desafios mesmo sem ter virado amigo nem
 * estar na mesma liga (pedido da caixa de sugestões, 8/12/2026). Referência:
 * docs/referencias/rivais-recentes-mensagens-chatgpt.png.
 */
import { normalize } from "./engine/grid";

export interface Rival {
  uid: string;
  name: string;
  avatar: string;
  frame?: string;
  /** Última partida com ele (ms). */
  at: number;
  /** Vitórias, derrotas e empates do jogador contra ele. */
  w: number;
  l: number;
  d: number;
  /** Salas cujo resultado já entrou no placar (as mais novas no fim). */
  rooms?: string[];
}
export type RivalBook = Record<string, Rival>;
export type RivalResult = "win" | "loss" | "draw";

/** Quantos rivais o aparelho guarda (os mais antigos saem). */
export const RIVALS_MAX = 30;
const ROOMS_KEPT = 12;

const trim = (book: RivalBook): RivalBook => {
  const list = Object.values(book);
  if (list.length <= RIVALS_MAX) return book;
  return Object.fromEntries(
    list
      .sort((a, b) => b.at - a.at)
      .slice(0, RIVALS_MAX)
      .map((r) => [r.uid, r]),
  );
};

/**
 * Guarda (ou atualiza) o rival da sala: nome, rosto e moldura mais recentes e a hora da partida.
 * Devolve o mesmo objeto quando nada mudou (para não gravar à toa).
 */
export function withRival(
  book: RivalBook | undefined,
  seat: { uid: string; name: string; avatar: string; frame?: string },
  at: number,
): RivalBook {
  const now = book ?? {};
  const old = now[seat.uid];
  if (
    old &&
    old.name === seat.name &&
    old.avatar === seat.avatar &&
    old.frame === seat.frame &&
    old.at >= at
  )
    return now;
  const next: Rival = {
    ...(old ?? { w: 0, l: 0, d: 0 }),
    uid: seat.uid,
    name: seat.name,
    avatar: seat.avatar,
    frame: seat.frame,
    at: Math.max(old?.at ?? 0, at),
  };
  if (!seat.frame) delete next.frame;
  return trim({ ...now, [seat.uid]: next });
}

/** Soma o resultado da sala `code` ao placar contra `uid`, uma vez por sala. */
export function withRivalResult(
  book: RivalBook | undefined,
  uid: string,
  code: string,
  result: RivalResult,
): RivalBook {
  const now = book ?? {};
  const old = now[uid];
  if (!old || old.rooms?.includes(code)) return now;
  return {
    ...now,
    [uid]: {
      ...old,
      w: old.w + (result === "win" ? 1 : 0),
      l: old.l + (result === "loss" ? 1 : 0),
      d: old.d + (result === "draw" ? 1 : 0),
      rooms: [...(old.rooms ?? []), code].slice(-ROOMS_KEPT),
    },
  };
}

/** Texto sem acento nem caixa, para a busca pelo nome. */
const key = (text: string) =>
  normalize(text).toLowerCase().replace(/\s+/g, " ");

/** Rivais do mais recente ao mais antigo; com `query`, só os que têm esse pedaço no nome. */
export function recentRivals(book: RivalBook | undefined, query = ""): Rival[] {
  const q = key(query.trim());
  return Object.values(book ?? {})
    .filter((r) => !q || key(r.name).includes(q))
    .sort((a, b) => b.at - a.at);
}

/** Horas (ou dias, a partir de 48 h) desde a última partida: para "há 2 h" / "há 3 d". */
export function agoOf(at: number, now = Date.now()) {
  const hours = Math.max(0, Math.floor((now - at) / 3_600_000));
  return hours < 48
    ? { n: hours, unit: "h" as const }
    : { n: Math.floor(hours / 24), unit: "d" as const };
}
