/**
 * Presentes entre jogadores (pedido do dono em 30/11/2026): quem envia paga com moedas do jogo e o
 * outro recebe moedas, um avatar premium, uma moldura ou um tabuleiro, com uma frase pronta (sem
 * texto livre, para não precisar moderar). Vale para amigos e para qualquer jogador com perfil (o
 * botão fica no perfil de quem é visto, como os rivais da liga). Sem limite de quantidade, mas só
 * quem está conectado ao Google Play Games envia (dificulta juntar moedas de contas descartáveis).
 *
 * Regras puras: o que custa, o que é válido e como o presente entra no jogador. O envio e a caixa
 * de presentes ficam em `services/online` (`gifts/{para}/{id}` no banco).
 */
import { ALL_PREMIUM_AVATARS, AVATAR_PRICES, ownsAvatar } from "./avatars";
import { BOARD_IDS, BOARD_PRICES, isBoardId, ownsBoard } from "./boards";
import {
  CHRISTMAS_UNTIL,
  FRAME_IDS,
  FRAME_PRICES,
  isFrameId,
  ownsFrame,
} from "./frames";

export type GiftKind = "coins" | "avatar" | "frame" | "board";
export const GIFT_KINDS: readonly GiftKind[] = [
  "coins",
  "avatar",
  "frame",
  "board",
];
/** Quantias de moedas que dá para enviar (a regra do banco aceita só estas). */
export const GIFT_COINS = [50, 100, 200, 500] as const;
/** Frases prontas (índice; o texto em cada idioma fica no i18n). */
export const GIFT_MESSAGES = 4;

/** O que vai no presente (sem quem envia). */
export interface GiftContent {
  kind: GiftKind;
  /** Avatar, moldura ou tabuleiro (não vai nas moedas). */
  item?: string;
  /** Moedas (só nas moedas). */
  amount?: number;
  /** Frase pronta (0 a GIFT_MESSAGES - 1). */
  msg: number;
}

/** Os itens de cada tipo que dá para presentear, na ordem da loja. */
export const giftItems = (kind: Exclude<GiftKind, "coins">): string[] =>
  kind === "avatar"
    ? ALL_PREMIUM_AVATARS.map((a) => a.id)
    : kind === "frame"
      ? [...FRAME_IDS]
      : [...BOARD_IDS];

/** O presente veio de alguém de fora do app (o banco é público para amigos): só passa o válido. */
export function isValidGift(g: Partial<GiftContent> | null | undefined) {
  if (!g || !GIFT_KINDS.includes(g.kind as GiftKind)) return false;
  if (!Number.isInteger(g.msg) || g.msg! < 0 || g.msg! >= GIFT_MESSAGES)
    return false;
  switch (g.kind) {
    case "coins":
      return (GIFT_COINS as readonly number[]).includes(g.amount as number);
    case "avatar":
      return typeof g.item === "string" && g.item in AVATAR_PRICES;
    case "frame":
      return isFrameId(g.item);
    case "board":
      return isBoardId(g.item);
  }
  return false;
}

/** Quanto custa para quem envia (o mesmo preço da loja). */
export function giftPrice(g: GiftContent): number {
  switch (g.kind) {
    case "coins":
      return g.amount ?? 0;
    case "avatar":
      return AVATAR_PRICES[g.item ?? ""] ?? 0;
    case "frame":
      return isFrameId(g.item) ? FRAME_PRICES[g.item] : 0;
    case "board":
      return isBoardId(g.item) ? BOARD_PRICES[g.item] : 0;
  }
}

/** Paga o presente: tira as moedas. Inválido ou sem moedas suficientes, nada muda. */
export function payGift<P extends { coins: number }>(p: P, g: GiftContent): P {
  const price = giftPrice(g);
  if (!isValidGift(g) || price <= 0 || p.coins < price) return p;
  return { ...p, coins: p.coins - price };
}

interface Inventory {
  coins: number;
  avatars?: string[];
  frames?: string[];
  boards?: string[];
}

/**
 * Abre o presente: moedas somam ao saldo; um item novo entra na coleção (sem trocar o que está em
 * uso). Um item que o jogador já tem vira o valor dele em moedas (`converted`), para o presente
 * nunca ser perdido. Presente inválido não muda nada.
 */
export function openGift<P extends Inventory>(
  p: P,
  g: GiftContent,
): { player: P; converted: number } {
  if (!isValidGift(g)) return { player: p, converted: 0 };
  const coins = (n: number) => ({
    player: { ...p, coins: p.coins + n },
    converted: g.kind === "coins" ? 0 : n,
  });
  const item = g.item!;
  switch (g.kind) {
    case "coins":
      return coins(g.amount!);
    case "avatar":
      return ownsAvatar(p, item)
        ? coins(giftPrice(g))
        : {
            player: { ...p, avatars: [...(p.avatars ?? []), item] },
            converted: 0,
          };
    case "frame":
      return isFrameId(item) && ownsFrame(p, item)
        ? coins(giftPrice(g))
        : {
            player: { ...p, frames: [...(p.frames ?? []), item] },
            converted: 0,
          };
    case "board":
      return isBoardId(item) && ownsBoard(p, item)
        ? coins(giftPrice(g))
        : {
            player: { ...p, boards: [...(p.boards ?? []), item] },
            converted: 0,
          };
  }
  return { player: p, converted: 0 };
}

/**
 * Presente do próprio jogo para todos os jogadores (pedido do dono em 30/11/2026): a moldura
 * Guirlanda de Natal, aberta numa janela na tela inicial até o fim da edição de Natal. Cada
 * presente tem um id e só vem uma vez por jogador; quem já tinha a moldura ganha o valor em moedas.
 * O aviso por notificação sai da Function `seasonGiftNotice` (functions/index.js).
 */
export const SEASON_GIFT = {
  id: "natal-2026",
  content: { kind: "frame", item: "natal-guirlanda", msg: 0 } as GiftContent,
  until: CHRISTMAS_UNTIL,
};

/** O presente do jogo ainda está esperando este jogador. */
export const seasonGiftDue = (
  p: { seasonGifts?: string[] },
  now = Date.now(),
) => now < SEASON_GIFT.until && !p.seasonGifts?.includes(SEASON_GIFT.id);

/** Abre o presente do jogo (uma vez só): a moldura entra na coleção e o id fica marcado. */
export function claimSeasonGift<
  P extends Inventory & { seasonGifts?: string[] },
>(p: P, now = Date.now()): { player: P; converted: number } {
  if (!seasonGiftDue(p, now)) return { player: p, converted: 0 };
  const opened = openGift(p, SEASON_GIFT.content);
  return {
    player: {
      ...opened.player,
      seasonGifts: [...(p.seasonGifts ?? []), SEASON_GIFT.id],
    },
    converted: opened.converted,
  };
}
