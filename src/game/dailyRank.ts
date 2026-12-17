/**
 * Ranking do desafio diário no aparelho (regras do servidor em functions/dailyRank.js). Só a
 * primeira partida do dia vale: a que começa com a semente do próprio dia (`daily:<data>:<nível>`),
 * a mesma grade, o mesmo rival e as mesmas peças para todos do idioma. O "Jogar de novo" usa outra
 * semente e vira treino.
 */
import {
  closeAt,
  DAILY_KEEP_DAYS,
  type DailyLang,
  type DailyResult,
} from "../../functions/dailyRank.js";
import type { Player } from "../services/repository";

export {
  DAILY_PRIZES,
  DAILY_TOP,
  closeAt,
  compareRows,
  rankDay,
  rankOf,
  type DailyLang,
  type DailyResult,
} from "../../functions/dailyRank.js";

/** Por que a partida do dia não entrou no ranking (os motivos do servidor e os do aparelho). */
export type PracticeReason =
  | "closed"
  | "not_started"
  | "already"
  | "score"
  | "too_fast"
  /** A partida já tinha começado (ou terminado) antes do ranking existir neste aparelho. */
  | "before"
  /** O jogador escolheu não enviar a pontuação ("Agora não"). */
  | "declined";

export interface DailyRankRecord {
  lang: DailyLang;
  /**
   * `started`: o servidor registrou o início da partida que vale; `done`: ela entrou no ranking;
   * `practice`: hoje nenhuma partida deste aparelho vale (ver `reason`).
   */
  state: "started" | "done" | "practice";
  /** Pontos da partida que vale, assim que ela termina (enviados ou esperando a internet). */
  score?: number;
  /** Posição e tamanho do ranking na hora do envio. */
  rank?: number;
  size?: number;
  reason?: PracticeReason;
  /**
   * Escolha do jogador no fim da partida que vale: `send` envia ao ranking; sem escolha, os
   * pontos esperam (o envio é opcional, para medir o interesse na competição).
   */
  choice?: "send" | "skip";
  /** O fechamento já foi lido (e o prêmio, se houve, pago). */
  paid?: true;
  /** Resultado final do dia, depois do fechamento. */
  result?: DailyResult;
}

/** Quantas datas ficam guardadas no aparelho. */
const KEEP = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

export const dailyRecord = (p: Player, date: string) => p.dailyRank?.[date];

/** Grava o registro da data `date` (ficam só as KEEP datas mais recentes). */
export function setDailyRecord(
  p: Player,
  date: string,
  record: DailyRankRecord,
): Player {
  const all = { ...p.dailyRank, [date]: record };
  const keep = Object.keys(all).sort().slice(-KEEP);
  return {
    ...p,
    dailyRank: Object.fromEntries(keep.map((d) => [d, all[d]])),
  };
}

/** Muda só uma parte do registro da data (sem registro, nada muda). */
export function patchDailyRecord(
  p: Player,
  date: string,
  patch: Partial<DailyRankRecord>,
): Player {
  const cur = dailyRecord(p, date);
  return cur ? setDailyRecord(p, date, { ...cur, ...patch }) : p;
}

/** A partida guardada é a que vale para o ranking (começou com a semente do próprio dia). */
export const isRankedSeed = (seed: string | undefined, sessionKey: string) =>
  seed === sessionKey;

/** Partidas que o jogador mandou enviar e esperam a internet para entrar no ranking. */
export const pendingFinishes = (p: Player) =>
  Object.entries(p.dailyRank ?? {}).filter(
    ([, r]) =>
      r.state === "started" &&
      r.choice === "send" &&
      typeof r.score === "number",
  );

/** Dias já fechados no servidor cujo resultado o aparelho ainda não leu. */
export const closedUnpaid = (p: Player, now = Date.now()) =>
  Object.entries(p.dailyRank ?? {}).filter(
    ([date, r]) =>
      r.state === "done" && !r.paid && closeAt(r.lang, date) <= now,
  );

/**
 * Paga o resultado do fechamento (uma vez só). Sem resultado no servidor, o dia só é dado por
 * encerrado quando ele já saiu do banco (DAILY_KEEP_DAYS depois de fechado).
 */
export function payDailyResult(
  p: Player,
  date: string,
  result: DailyResult | null,
  now = Date.now(),
): { player: Player; result?: DailyResult } {
  const cur = dailyRecord(p, date);
  if (!cur || cur.paid) return { player: p };
  if (!result) {
    const gone = now - closeAt(cur.lang, date) > DAILY_KEEP_DAYS * DAY_MS;
    return {
      player: gone ? patchDailyRecord(p, date, { paid: true }) : p,
    };
  }
  const coins = Math.max(0, Math.floor(result.coins) || 0);
  return {
    player: {
      ...patchDailyRecord(p, date, { paid: true, result }),
      coins: p.coins + coins,
    },
    result,
  };
}

/** Data (UTC) do dia anterior a `date`. */
export const dayBefore = (date: string) =>
  new Date(Date.parse(`${date}T12:00:00Z`) - DAY_MS).toISOString().slice(0, 10);

/** Partida que vale terminou e espera o jogador escolher se envia ao ranking. */
export const awaitingChoice = (rec: DailyRankRecord | undefined) =>
  !!rec &&
  rec.state === "started" &&
  typeof rec.score === "number" &&
  !rec.choice;
