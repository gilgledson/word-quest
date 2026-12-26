/** Tipos das regras das notificações (functions/lib.js), para os testes em TypeScript. */
export interface Notice {
  uid: string;
  kind:
    | "turn"
    | "remind"
    | "finished"
    | "timeoutWin"
    | "timeoutLoss"
    | "challenge"
    | "declined"
    | "friendRequest"
    | "friendAccepted"
    | "gift"
    | "seasonGift"
    | "leaguePassed"
    | "dailyRank";
  code: string;
  rival: string;
  /** Para onde o toque no aviso leva (padrão: a sala `/online/{code}`). */
  route?: string;
  /** Resultado do duelo; no ranking diário, a posição, o tamanho do ranking e as moedas. */
  result?:
    "win" | "draw" | "loss" | { rank: number; size: number; coins: number };
}
type Room = Record<string, unknown> | null | undefined;
export const TURN_DEADLINE_MS: number;
export const REMIND_BEFORE_MS: number;
export const ROOM_EXPIRE_MS: number;
export const ROOM_TIMEOUT: string;
export const ROOM_EXPIRED: string;
export const ROOM_DECLINED: string;
export const CHALLENGES_PER_DAY: number;
export const FRIEND_REQUESTS_PER_DAY: number;
export const FRIENDS_ROUTE: string;
export const LEAGUE_ROUTE: string;
export const DAILY_RANK_ROUTE: string;
export const GIFTS_ROUTE: string;
export const SEASON_GIFT_ROUTE: string;
export const GIFT_NOTICES_PER_DAY: number;
export function friendLinkAction(
  before: unknown,
  after: unknown,
  mirror: boolean,
): "mirror" | "unmirror" | "none";
export interface ChallengeEntry {
  from: string;
  name: string;
  avatar: string;
  frame?: string;
  /** Desafio do Construtor de Palavras. */
  mode?: "builder";
  preset?: string;
  at: number;
}
export function challengeIndex(
  before: Room,
  after: Room,
): {
  add?: { uid: string; code: string; entry: ChallengeEntry };
  remove?: { uid: string; code: string };
};
export function turnUid(room: Room): string | undefined;
/** Resumo da sala (`roomInfo/<código>`): sem grade, estado inteiro, chat e presença. */
export function roomInfoOf(room: Room): Record<string, unknown> | null;
export function noticesFor(before: Room, after: Room): Notice[];
export const PUSH_LANGS: string[];
export function pushLangOf(lang: unknown): "pt" | "en" | "es" | "fr";
export function messageFor(
  notice: Notice,
  lang: string | undefined,
): { title: string; body: string };
/** Aviso para todos (`broadcasts/<id>`): texto livre por idioma ou o presente do jogo; `null` = não envia. */
export function broadcastMessage(
  value: unknown,
  lang: string | undefined,
): { title: string; body: string; route: string; kind: string } | null;
/** Imagem grande do aviso (Android) por tipo, ou nada. */
export function imageFor(kind: string): string | undefined;
export function apnsFor(code?: string): {
  headers: Record<string, string>;
  payload: { aps: { sound: string } };
};
export function sweepAction(
  room: Room,
  now: number,
  remindedRev: number | undefined,
):
  | { kind: "none" | "expire" }
  | { kind: "timeout"; loser: string }
  | { kind: "remind"; notice: Notice };
export function tokenKey(token: string): string;

/** Título e texto da notificação de uma mensagem da equipe; sem um deles, `null`. */
export function teamMessageText(
  value: unknown,
): { title: string; body: string } | null;
