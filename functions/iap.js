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
