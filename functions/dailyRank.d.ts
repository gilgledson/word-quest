/** Tipos das regras do ranking diário (functions/dailyRank.js), para o app e os testes. */
export type DailyLang = "pt" | "en" | "es" | "fr";
export interface DailyRow {
  uid: string;
  score: number;
  /** Duração da partida medida pelo servidor (ms). */
  ms?: number;
  /** Quando a partida terminou (ms, hora do servidor). */
  at?: number;
}
/** Resultado do dia gravado em `dailyRankResult/{idioma}/{data}/{uid}`. */
export interface DailyResult {
  rank: number;
  size: number;
  score: number;
  coins: number;
  /** Ficou no pódio, mas sem o Play Games conectado: não recebeu as moedas. */
  noPlay?: true;
}
export const DAILY_PRIZES: readonly number[];
export const DAILY_LANGS: readonly DailyLang[];
export function dailyLangOf(lang: unknown): DailyLang;
export const MIN_MATCH_MS: number;
export const DAILY_SCORE_CAP: number;
export const DAILY_TOP: number;
export const DAILY_KEEP_DAYS: number;
export function utcDate(ms: number): string;
export function brDate(ms: number): string;
export function isDate(date: unknown): date is string;
export function dateOpen(lang: unknown, date: unknown, now: number): boolean;
export function closeAt(lang: unknown, date: string): number;
export function datesToClose(lang: unknown, now: number): string[];
export function staleDates(now: number): string[];
export function validScore(score: unknown): score is number;
export function finishProblem(opts: {
  lang: unknown;
  date: unknown;
  score: unknown;
  run: { startedAt?: number; done?: number | boolean } | null | undefined;
  closed: boolean;
  now: number;
}): "closed" | "not_started" | "already" | "score" | "too_fast" | undefined;
export function markRunDone<
  T extends { startedAt?: number; done?: number | boolean },
>(
  cur: T | null | undefined,
  now: number,
): (T & { done: number }) | null | undefined;
export function rowLooks(data: unknown): {
  name: string;
  avatar: string;
  frame?: string;
  plus?: true;
};
export function compareRows(a: DailyRow, b: DailyRow): number;
export function rankDay<T extends DailyRow>(rows: T[]): T[];
export function rankOf(mine: DailyRow, rows: DailyRow[]): number;
export function rowsOf(day: unknown): DailyRow[];
export function prizeOf(rank: number, score: number, linked: boolean): number;
export function podiumOf<T extends DailyRow>(ranked: T[]): T[];
export function closeDay(
  rows: DailyRow[],
  linked: Set<string>,
): (DailyResult & { uid: string })[];
