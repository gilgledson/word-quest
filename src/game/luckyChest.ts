/**
 * Baú da sorte (pedido do dono em 7/12/2026): na aba Itens da loja, por `LUCKY_CHEST.price` moedas,
 * sai um cosmético que o jogador ainda não tem (avatar premium, moldura ou tabuleiro), sorteado por
 * igual entre os que faltam. Os de Natal só entram enquanto estão à venda. Quem já tem tudo não vê o
 * botão de abrir. Serve de destino para as moedas de quem joga muito.
 *
 * Regra pura: o que pode sair e como o prêmio entra no jogador (reaproveita `openGift`).
 */
import { ALL_PREMIUM_AVATARS, CHRISTMAS_AVATARS } from "./avatars";
import { BOARD_IDS } from "./boards";
import { CHRISTMAS_FRAMES, christmasOnSale, FRAME_IDS } from "./frames";
import { openGift, type GiftKind } from "./gifts";
import { ownsAvatar } from "./avatars";
import { ownsBoard } from "./boards";
import { ownsFrame } from "./frames";

export const LUCKY_CHEST = {
  price: 150,
} as const;

export interface LuckyPrize {
  kind: Exclude<GiftKind, "coins">;
  item: string;
}

interface Inventory {
  coins: number;
  avatars?: string[];
  frames?: string[];
  boards?: string[];
}

/** Os cosméticos que ainda podem sair para este jogador. */
export function luckyPool(p: Inventory, now = Date.now()): LuckyPrize[] {
  const onSale = christmasOnSale(now);
  const xmasAvatars = new Set(CHRISTMAS_AVATARS.map((a) => a.id));
  const xmasFrames = new Set<string>(CHRISTMAS_FRAMES);
  return [
    ...ALL_PREMIUM_AVATARS.filter(
      (a) => (onSale || !xmasAvatars.has(a.id)) && !ownsAvatar(p, a.id),
    ).map((a) => ({ kind: "avatar" as const, item: a.id })),
    ...FRAME_IDS.filter(
      (id) => (onSale || !xmasFrames.has(id)) && !ownsFrame(p, id),
    ).map((id) => ({ kind: "frame" as const, item: id })),
    ...BOARD_IDS.filter((id) => !ownsBoard(p, id)).map((id) => ({
      kind: "board" as const,
      item: id,
    })),
  ];
}

/**
 * Abre o baú: tira o preço e põe um cosmético sorteado na coleção (sem trocar o que está em uso).
 * Sem moedas ou sem nada a sortear, nada muda e o prêmio é `null`. `rand` em [0, 1).
 */
export function openLuckyChest<P extends Inventory>(
  p: P,
  rand: number = Math.random(),
  now = Date.now(),
): { player: P; prize: LuckyPrize | null } {
  const pool = luckyPool(p, now);
  if (!pool.length || p.coins < LUCKY_CHEST.price)
    return { player: p, prize: null };
  const prize =
    pool[
      Math.min(pool.length - 1, Math.floor(Math.max(0, rand) * pool.length))
    ];
  const paid = { ...p, coins: p.coins - LUCKY_CHEST.price };
  const { player } = openGift(paid, { ...prize, msg: 0 });
  return { player, prize };
}
