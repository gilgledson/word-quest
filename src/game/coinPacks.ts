/**
 * Pacotes de moedas pagos (Google Play, compra de produto consumível). Os ids são os mesmos dos
 * produtos criados na Play Console e da lista da Function `coinPurchase` (functions/iap.js), que
 * confere cada compra antes de o jogo entregar as moedas. O preço mostrado vem da Play, já na moeda
 * do jogador; aqui ficam só as moedas de cada pacote.
 */
import type { Player } from "../services/repository";

export type PackId =
  "oferta_inicio" | "moedas_400" | "moedas_1000" | "moedas_2500";

export interface CoinPack {
  id: PackId;
  coins: number;
  /** Só uma vez por jogador (a oferta de início). */
  once?: boolean;
  /** Selo do card. */
  tag?: "oferta" | "popular" | "valor";
}

export const COIN_PACKS: CoinPack[] = [
  { id: "oferta_inicio", coins: 600, once: true, tag: "oferta" },
  { id: "moedas_400", coins: 400 },
  { id: "moedas_1000", coins: 1000, tag: "popular" },
  { id: "moedas_2500", coins: 2500, tag: "valor" },
];
export const PACK_IDS = COIN_PACKS.map((p) => p.id);

export const packOf = (id: string) => COIN_PACKS.find((p) => p.id === id);

/** Quantos pedidos entregues o jogador guarda (para não entregar o mesmo pedido duas vezes). */
const KEEP_ORDERS = 50;

/** Pacotes à venda para este jogador (a oferta de início some depois de comprada). */
export const packsFor = (p: Player) =>
  COIN_PACKS.filter((pack) => !(pack.once && p.starterBought));

/** O pedido já foi entregue neste jogador. */
export const delivered = (p: Player, orderId: string) =>
  (p.iapOrders ?? []).includes(orderId);

/**
 * Entrega as moedas de um pedido conferido. Sem efeito se o pedido já foi entregue (a mesma compra
 * pode voltar: o app fechou antes de consumir, ou o servidor respondeu duas vezes).
 */
export function creditPack(
  p: Player,
  packId: PackId,
  orderId: string,
  coins: number,
): Player {
  if (delivered(p, orderId)) return p;
  const pack = packOf(packId);
  return {
    ...p,
    coins: p.coins + coins,
    iapOrders: [...(p.iapOrders ?? []), orderId].slice(-KEEP_ORDERS),
    ...(pack?.once ? { starterBought: true } : {}),
  };
}
