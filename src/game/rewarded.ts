/**
 * Vídeo premiado (opcional): o jogador escolhe assistir a um vídeo e ganha moedas para a loja.
 * Regra pura: quantos vídeos ainda valem hoje e quanto cada um paga. O limite volta a zero no dia
 * seguinte, pela mesma data do jogo da recompensa diária (`today()`, AAAA-MM-DD).
 *
 * As moedas só entram quando o anúncio confirma a recompensa (vídeo assistido até o fim); um vídeo
 * fechado antes não paga nem conta no limite (ver `services/rewardedAds`).
 */
import { duelCoins, economy } from "./engine/types";

/** Dicas que o vídeo do aviso "Faltam moedas para a dica" dá (no lugar das moedas). */
export const VIDEO_HINTS = 5;

export const REWARDED = {
  /** Moedas por vídeo na loja. */
  coins: 150,
  /** Vídeos premiados por dia (loja e fim do duelo, somados). */
  maxPerDay: 5,
} as const;

/**
 * Onde o botão apareceu: card da loja, atalho de quem não tem moedas, fim do duelo, o tema grátis
 * do Crie seu tema (esse não paga moedas: libera um tema por dia) e o aviso de moedas que faltam
 * para a dica, na partida (`hint`).
 */
export type RewardedPlace =
  "home" | "shop" | "shop_short" | "duel_end" | "tema_ia" | "hint";

export interface RewardedState {
  /** Dia (AAAA-MM-DD) da contagem abaixo. */
  date: string;
  /** Vídeos premiados que pagaram nesse dia. */
  count: number;
  /** Partidas (chave da sessão) cujas moedas já foram dobradas nesse dia. */
  doubled?: string[];
}

/** Vídeos usados hoje (de outro dia não conta). */
export const usedToday = (s: RewardedState | undefined, today: string) =>
  s?.date === today ? s.count : 0;

/** Quantos vídeos ainda pagam hoje. */
export const videosLeft = (s: RewardedState | undefined, today: string) =>
  Math.max(0, REWARDED.maxPerDay - usedToday(s, today));

/** A partida já teve as moedas dobradas hoje. */
export const alreadyDoubled = (
  s: RewardedState | undefined,
  today: string,
  key: string,
) => s?.date === today && !!s.doubled?.includes(key);

/**
 * Credita um vídeo assistido até o fim: soma `coins` e conta no limite do dia. Sem vídeo restante
 * hoje (ou com moedas inválidas), nada muda. Com `doubleKey`, marca a partida como dobrada (e uma
 * partida já dobrada não paga de novo).
 */
export function creditVideo<
  P extends { coins: number; rewarded?: RewardedState },
>(p: P, today: string, coins: number = REWARDED.coins, doubleKey?: string): P {
  if (!(coins > 0) || videosLeft(p.rewarded, today) <= 0) return p;
  if (doubleKey && alreadyDoubled(p.rewarded, today, doubleKey)) return p;
  const same = p.rewarded?.date === today;
  const doubled = same ? (p.rewarded?.doubled ?? []) : [];
  return {
    ...p,
    coins: p.coins + Math.floor(coins),
    rewarded: {
      date: today,
      count: usedToday(p.rewarded, today) + 1,
      ...(doubleKey || doubled.length
        ? { doubled: doubleKey ? [...doubled, doubleKey] : doubled }
        : {}),
    },
  };
}

/**
 * Credita um vídeo que paga dicas (aviso de moedas da Dica): soma `hints` ao saldo `videoHints` e
 * conta no mesmo limite diário dos vídeos de moedas. Sem vídeo restante hoje, nada muda.
 */
export function creditVideoHints<
  P extends { rewarded?: RewardedState; videoHints?: number },
>(p: P, today: string, hints: number = VIDEO_HINTS): P {
  if (!(hints > 0) || videosLeft(p.rewarded, today) <= 0) return p;
  const same = p.rewarded?.date === today;
  return {
    ...p,
    videoHints: (p.videoHints ?? 0) + Math.floor(hints),
    rewarded: {
      ...(same ? p.rewarded : {}),
      date: today,
      count: usedToday(p.rewarded, today) + 1,
    },
  };
}

/** Gasta uma dica do vídeo (nunca abaixo de zero). */
export const spendVideoHint = <P extends { videoHints?: number }>(p: P): P => ({
  ...p,
  videoHints: Math.max(0, (p.videoHints ?? 0) - 1),
});

/**
 * Junta a contagem do aparelho com a da nuvem: vale o dia mais recente e, no mesmo dia, o maior
 * número (trocar de aparelho não devolve vídeos ao limite).
 */
export function mergeRewarded(
  local: RewardedState | undefined,
  cloud: Pick<RewardedState, "date" | "count"> | undefined,
): RewardedState | undefined {
  if (!cloud) return local;
  if (!local || cloud.date > local.date)
    return { date: cloud.date, count: cloud.count };
  if (cloud.date < local.date) return local;
  return { ...local, count: Math.max(local.count, cloud.count) };
}

/**
 * Moedas que o vídeo do fim do duelo pode dobrar: as que esta partida acabou de pagar. Zero (sem
 * oferta) ao reabrir uma partida já paga, numa revanche que não paga, no tutorial e na derrota que
 * não paga nada. Vale para Aventura, Casual, Diário e duelo ao vivo (com pessoa ou com o rival).
 */
export function doubleableCoins(o: {
  result: "win" | "draw" | "loss";
  daily: boolean;
  online: boolean;
  /** A partida ainda não tinha pago quando começou (ver `settleSession`). */
  unpaid: boolean;
  tutorial: boolean;
  /** Moedas que a partida pagou de fato (`Session.paid`), quando conhecidas. */
  paid?: number;
}): number {
  if (!o.unpaid || o.tutorial) return 0;
  if (o.paid !== undefined) return Math.max(0, o.paid);
  const paid = o.daily
    ? o.result === "win"
      ? economy.daily
      : 0
    : duelCoins(o.result, o.online);
  return Math.max(0, paid);
}
