/**
 * "Sem anúncios" (compra única) e a assinatura WordQuest Plus (plano do dono, 7/12/2026:
 * docs/planos/assinatura-sem-anuncios.md). Regras puras: quem está sem anúncios, quem é Plus e
 * quanto os benefícios do Plus valem. O direito vem da Play, conferido pela Function
 * `premiumPurchase` (functions/iap.js), e fica guardado no jogador para valer sem internet.
 *
 * - Sem anúncios: tira o vídeo de tela cheia entre partidas (o vídeo premiado continua, opcional)
 *   e dá `noAdsBonus` moedas uma vez.
 * - Plus: sem tela cheia; moedas do vídeo premiado sem assistir (mesmo limite do dia); +50% nas
 *   moedas de vitória e empate; recompensa diária em dobro; a 1ª dica de cada partida grátis.
 */

/** Ids dos produtos na Play Console (os mesmos de functions/iap.js). */
export const NO_ADS_ID = "sem_anuncios";
export const PLUS_ID = "plus";
/** Planos da assinatura (ids dos planos básicos na Play Console). */
export const PLUS_PLANS = ["anual", "mensal"] as const;
export type PlusPlan = (typeof PLUS_PLANS)[number];

export const PREMIUM = {
  /** Moedas de presente na compra do "Sem anúncios" (uma vez por jogador). */
  noAdsBonus: 300,
  /** Multiplicador das moedas de vitória e empate do Plus. */
  duelBoost: 1.5,
  /** Multiplicador da recompensa diária do Plus. */
  dailyBoost: 2,
  /**
   * Folga depois do fim do período pago, para quem está sem internet quando a assinatura renova
   * (a renovação só chega na próxima conferência com a Play).
   */
  graceMs: 3 * 24 * 60 * 60_000,
} as const;

export interface PremiumState {
  /** Comprou o "Sem anúncios". */
  noAds?: boolean;
  /** Até quando o Plus vale (ms desde 1970), pela última conferência com a Play. */
  plusUntil?: number;
  /** Plano da assinatura (mensal, anual). */
  plusPlan?: string;
  /** A assinatura renova sozinha (falso: cancelada, vale até `plusUntil`). */
  plusRenews?: boolean;
  /** As moedas de presente do "Sem anúncios" já foram entregues. */
  noAdsBonus?: boolean;
}

type WithPremium = { premium?: PremiumState };

/**
 * O Plus está valendo. Passado o fim do período, ainda vale por `graceMs` se a assinatura renova
 * sozinha (a confirmação da renovação chega na próxima abertura com internet).
 */
export function isPlus(p: WithPremium, now: number = Date.now()): boolean {
  const s = p.premium;
  if (!s?.plusUntil) return false;
  const end = s.plusRenews ? s.plusUntil + PREMIUM.graceMs : s.plusUntil;
  return now < end;
}

/** Sem vídeo de tela cheia: comprou "Sem anúncios" ou é Plus. */
export const adFree = (p: WithPremium, now: number = Date.now()) =>
  !!p.premium?.noAds || isPlus(p, now);

/** Moedas de vitória ou empate, com o bônus do Plus (perder continua sem pagar). */
export const boostDuel = (coins: number, plus: boolean) =>
  plus && coins > 0 ? Math.round(coins * PREMIUM.duelBoost) : coins;

/** Moedas da recompensa diária, com o bônus do Plus. */
export const boostDaily = (coins: number, plus: boolean) =>
  plus ? coins * PREMIUM.dailyBoost : coins;

/** Preço da dica: a 1ª de cada partida sai grátis para o Plus. */
export const plusHintCost = (
  cost: number | undefined,
  hintsUsed: number,
  plus: boolean,
) => (cost !== undefined && plus && hintsUsed === 0 ? 0 : cost);

/**
 * Registra o "Sem anúncios" conferido: liga o direito e, com `gift` (compra nova, ainda não
 * confirmada na Play), soma as moedas de presente uma vez. Restaurar uma compra antiga (outro
 * aparelho, reinstalação) não paga o presente outra vez.
 */
export function grantNoAds<P extends WithPremium & { coins: number }>(
  p: P,
  gift = true,
): P {
  const s = p.premium ?? {};
  const bonus = gift && !s.noAdsBonus ? PREMIUM.noAdsBonus : 0;
  if (s.noAds && !bonus) return p;
  return {
    ...p,
    coins: p.coins + bonus,
    premium: {
      ...s,
      noAds: true,
      ...(bonus || s.noAdsBonus ? { noAdsBonus: true } : {}),
    },
  };
}

/** Registra a assinatura conferida: até quando vale, o plano e se renova. */
export function grantPlus<P extends WithPremium>(
  p: P,
  until: number,
  plan: string | undefined,
  renews: boolean,
): P {
  return {
    ...p,
    premium: {
      ...p.premium,
      plusUntil: until,
      ...(plan ? { plusPlan: plan } : {}),
      plusRenews: renews,
    },
  };
}

/** A Play disse que a assinatura não vale mais (expirou, reembolsada): o Plus acaba agora. */
export function endPlus<P extends WithPremium>(p: P): P {
  if (!p.premium?.plusUntil) return p;
  const { plusUntil: _u, plusRenews: _r, plusPlan: _p, ...rest } = p.premium;
  return { ...p, premium: rest };
}

/**
 * Dias diferentes de jogo (`playDays` em services/review) para o Plus aparecer sozinho. Antes disso
 * o jogador ainda não se envolveu com o jogo e quase ninguém assina (7 a 12/12/2026: 224 ofertas na
 * 2ª abertura e depois da tela cheia, nenhuma assinatura). Na loja o Plus continua sempre à mão.
 */
export const PLUS_MIN_DAYS = 3;

/**
 * Oferta do Plus depois de um vídeo de tela cheia: no máximo uma por dia, só para quem já jogou em
 * `PLUS_MIN_DAYS` dias diferentes e ainda vê anúncios.
 */
export const plusNudgeDue = (
  p: WithPremium & { plusNudge?: string },
  today: string,
  playedDays: number,
  now: number = Date.now(),
) => playedDays >= PLUS_MIN_DAYS && !adFree(p, now) && p.plusNudge !== today;

/**
 * Convite do Plus ao entrar no jogo: uma vez só, depois do tutorial, quando o jogador já jogou em
 * `PLUS_MIN_DAYS` dias diferentes, e só para quem ainda vê anúncios.
 */
export const plusOpenDue = (
  p: WithPremium & {
    plusOpenShown?: boolean;
    tutorialDone?: boolean;
  },
  playedDays: number,
  now: number = Date.now(),
) =>
  playedDays >= PLUS_MIN_DAYS &&
  !p.plusOpenShown &&
  !!p.tutorialDone &&
  !adFree(p, now);

/** Período da Play ("P1M", "P1Y", "P3D") em partes, para o texto do plano. */
export function parsePeriod(iso: string | undefined) {
  const m = /^P(\d+)([DWMY])$/.exec(iso ?? "");
  if (!m) return undefined;
  return { n: Number(m[1]), unit: m[2] as "D" | "W" | "M" | "Y" };
}

/** Quanto o plano anual economiza em relação a 12 meses do mensal (em %, arredondado). */
export function yearlySaving(monthlyMicros?: number, yearlyMicros?: number) {
  if (!monthlyMicros || !yearlyMicros) return undefined;
  const off = Math.round((1 - yearlyMicros / (monthlyMicros * 12)) * 100);
  return off > 0 ? off : undefined;
}

/** Cotação da próxima Dica: preço, por que saiu grátis e se gasta uma dica de boas-vindas. */
export type HintQuote = {
  cost: number;
  freeReason: "plus" | "starter" | "video" | null;
  consumeStarterHint: boolean;
  /** Sai do saldo de dicas ganhas em vídeo (game/rewarded `videoHints`). */
  consumeVideoHint?: true;
};

/**
 * Regra única do preço da Dica (tela, débito, ajuda automática e medição usam esta): na 1ª dica da
 * partida, o Plus sai grátis sem gastar o saldo de boas-vindas; senão, no duelo fácil fora do
 * online, uma dica de boas-vindas (game/starterHints) paga a dica. `undefined` = limite de dicas.
 */
export function quoteHint(o: {
  /** Preço normal (`hintCost`); `undefined` quando o limite acabou. */
  baseCost: number | undefined;
  hintsUsedInMatch: number;
  plus: boolean;
  easyDuel: boolean;
  online: boolean;
  starterLeft: number;
  /** Dicas ganhas em vídeo ainda guardadas (valem em qualquer dica, depois das grátis acima). */
  videoHints?: number;
}): HintQuote | undefined {
  if (o.baseCost === undefined) return undefined;
  const first = o.hintsUsedInMatch === 0;
  if (first && o.plus)
    return { cost: 0, freeReason: "plus", consumeStarterHint: false };
  if (first && o.easyDuel && !o.online && o.starterLeft > 0)
    return { cost: 0, freeReason: "starter", consumeStarterHint: true };
  if ((o.videoHints ?? 0) > 0)
    return {
      cost: 0,
      freeReason: "video",
      consumeStarterHint: false,
      consumeVideoHint: true,
    };
  return { cost: o.baseCost, freeReason: null, consumeStarterHint: false };
}
