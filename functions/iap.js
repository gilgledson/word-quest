/**
 * Pacotes de moedas pagos (regras puras, testadas em src/tests/pacotes-moedas.test.ts).
 *
 * A Function `coinPurchase` consulta a compra na API da Google Play (Android Publisher) e só
 * devolve as moedas de uma compra paga e ainda não consumida. As moedas de cada pacote ficam aqui,
 * no servidor: o aparelho não escolhe quanto recebe.
 */

/** Moedas de cada produto (mesmos ids da Play Console e de src/game/coinPacks.ts). */
export const PACK_COINS = {
  oferta_inicio: 600,
  moedas_400: 400,
  moedas_1000: 1000,
  moedas_2500: 2500,
};

/**
 * A compra vale: paga (`purchaseState` 0) e ainda não consumida (`consumptionState` 0). Depois de
 * consumida, a mesma compra não entrega moedas de novo.
 * @param {{ purchaseState?: number, consumptionState?: number } | null | undefined} p
 */
export function purchaseValid(p) {
  return !!p && (p.purchaseState ?? 0) === 0 && (p.consumptionState ?? 0) === 0;
}

/**
 * Chave do registro da compra no banco (o número do pedido, ou o token nas compras de teste), sem os
 * caracteres que o Realtime Database não aceita em chaves.
 * @param {string} id
 */
export function purchaseKey(id) {
  return id.replace(/[.#$/[\]]/g, "_").slice(0, 700);
}

/**
 * "Sem anúncios" (compra única que não se consome) e a assinatura WordQuest Plus. Mesmos ids da
 * Play Console e de src/game/premium.ts.
 */
export const NO_ADS_ID = "sem_anuncios";
export const PLUS_ID = "plus";

/**
 * "Sem anúncios" vale: compra paga (`purchaseState` 0). Não é consumida, então não se olha o
 * consumo; reembolsada ou cancelada, a Play muda o estado e deixa de valer.
 * @param {{ purchaseState?: number } | null | undefined} p
 */
export function noAdsValid(p) {
  return !!p && (p.purchaseState ?? 0) === 0;
}

/** Estados da assinatura (API subscriptionsv2) em que o jogador ainda tem o Plus. */
const PLUS_STATES = new Set([
  "SUBSCRIPTION_STATE_ACTIVE",
  // Pagamento recusado, mas a Play ainda tenta cobrar: os benefícios continuam.
  "SUBSCRIPTION_STATE_IN_GRACE_PERIOD",
  // Cancelada: não renova, mas vale até o fim do período já pago.
  "SUBSCRIPTION_STATE_CANCELED",
]);

/**
 * Até quando a assinatura vale (ms desde 1970) e o plano (mensal, anual), pela resposta da API
 * `purchases.subscriptionsv2.get`. Sem direito agora (expirada, suspensa, pendente): `undefined`.
 * @param {any} sub
 * @param {number} now
 */
export function plusEntitlement(sub, now) {
  if (!sub || !PLUS_STATES.has(sub.subscriptionState)) return undefined;
  let until = 0;
  let plan;
  for (const item of sub.lineItems ?? []) {
    if (item.productId !== PLUS_ID) continue;
    const t = Date.parse(item.expiryTime ?? "");
    if (Number.isFinite(t) && t > until) {
      until = t;
      plan = item.offerDetails?.basePlanId;
    }
  }
  if (until <= now) return undefined;
  return {
    until,
    plan: typeof plan === "string" ? plan : undefined,
    test: !!sub.testPurchase,
  };
}
