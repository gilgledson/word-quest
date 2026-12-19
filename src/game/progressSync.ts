/**
 * Progresso NÃO econômico guardado na conta (Realtime Database, `progress/{uid}`), para quem ligou
 * uma conta Google (plano: docs/planos/login-google.md, seção 5).
 *
 * Vai só o que nunca dá moeda, item ou benefício por si só:
 * - estados que só crescem (estrelas, palavras, Livro, diário feito, melhores resultados, Torre,
 *   tutorial/dicas vistas), juntados pelo maior valor ou pela união;
 * - marcadores de recompensa JÁ RESGATADA (conquistas resgatadas, baús abertos, dicas de boas-vindas
 *   usadas): só crescem e só BLOQUEIAM recompensas (receber um marcador nunca paga nada; impede que
 *   o outro aparelho pague de novo);
 * - o nome escolhido e o avatar em uso, se for um avatar gratuito.
 *
 * Fica de fora, no comportamento de hoje (cada aparelho + Jogos salvos do Play Games): moedas,
 * avatares/molduras/tabuleiros comprados e em uso, itens, pedidos de compra, oferta de início, dicas
 * de vídeo, contagem de vídeos do dia, sequência de dias e Plus.
 *
 * A junção reaproveita `mergeCloud` (a mesma do save do Play Games), preenchendo os campos
 * econômicos com "nada": maior(local, 0) = local, união(local, []) = local.
 */
import { isPremiumAvatar } from "./avatars";
import { mergeCloud, parseCloud, toCloud, type CloudSave } from "./cloudSave";
import type { Player } from "../services/repository";

/** Campos do save que vão para `progress/{uid}` (as regras do banco só aceitam estes). */
export const PROGRESS_KEYS = [
  "name",
  "avatar",
  "stars",
  "daily",
  "duels",
  "wordsFound",
  "achievements",
  "cleanWins",
  "chestsOpened",
  "tutorialDone",
  "tourDone",
  "tipsSeen",
  "jokerTourDone",
  "starterHintsUsed",
  "builderStars",
  "builderChestsOpened",
  "builderStats",
  "towerBest",
  "book",
  "friendsSeen",
] as const satisfies readonly (keyof CloudSave)[];

/** Campos econômicos ou reversíveis que NUNCA vão para `progress` (testado). */
export const EXCLUDED_KEYS = [
  "coins",
  "avatars",
  "frames",
  "frame",
  "boards",
  "board",
  "iapOrders",
  "starterBought",
  "offerUntil",
  "videoHints",
  "rewarded",
  "streak",
] as const satisfies readonly (keyof CloudSave)[];

type ProgressKey = (typeof PROGRESS_KEYS)[number];
export type ProgressSave = Pick<CloudSave, "v"> &
  Partial<Pick<CloudSave, ProgressKey>>;

/** Nó gravado no banco: cada campo como texto JSON (as regras limitam nomes e tamanhos). */
export type ProgressNode = { v: 1; at: number } & Partial<
  Record<ProgressKey, string>
>;

/** O que este jogador tem de progresso não econômico. */
export function toProgress(p: Player): ProgressSave {
  const all = toCloud(p) as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = { v: 1 };
  for (const k of PROGRESS_KEYS) if (all[k] !== undefined) out[k] = all[k];
  // Avatar pago só vale onde foi comprado: não acompanha a conta (seria usar sem ter).
  if (typeof out.avatar === "string" && isPremiumAvatar(out.avatar))
    delete out.avatar;
  return out as ProgressSave;
}

/** Texto do progresso (para saber se algo mudou desde o último envio). */
export const progressText = (p: Player) => JSON.stringify(toProgress(p));

export function toNode(save: ProgressSave, at: number): ProgressNode {
  const node: Record<string, unknown> = { v: 1, at };
  for (const k of PROGRESS_KEYS)
    if (save[k] !== undefined) node[k] = JSON.stringify(save[k]);
  return node as ProgressNode;
}

/**
 * Lê o nó do banco. Campo fora do formato é descartado (validação de `parseCloud`, campo a campo);
 * campo econômico que aparecer é ignorado, mesmo que alguém o tenha gravado.
 */
export function fromNode(node: unknown): ProgressSave | undefined {
  if (typeof node !== "object" || node === null) return undefined;
  const raw = node as Record<string, unknown>;
  if (raw.v !== 1) return undefined;
  const obj: Record<string, unknown> = { v: 1 };
  for (const k of PROGRESS_KEYS) {
    const text = raw[k];
    if (typeof text !== "string") continue;
    try {
      obj[k] = JSON.parse(text);
    } catch {
      /* campo estragado: fica de fora */
    }
  }
  const parsed = parseCloud(JSON.stringify(obj));
  if (!parsed) return undefined;
  const out: Record<string, unknown> = { v: 1 };
  for (const k of PROGRESS_KEYS)
    if (obj[k] !== undefined)
      out[k] = (parsed as unknown as Record<string, unknown>)[k];
  if (typeof out.avatar === "string" && isPremiumAvatar(out.avatar))
    delete out.avatar;
  return out as ProgressSave;
}

/**
 * Junta o progresso da conta ao do aparelho sem perder nada de nenhum dos dois e sem tocar em nada
 * econômico: moedas, itens, compras, sequência e prazos ficam exatamente como estão no aparelho.
 */
export function mergeProgress(local: Player, save: ProgressSave): Player {
  const cloud: CloudSave = {
    v: 1,
    name: save.name ?? "",
    avatar: save.avatar ?? "",
    coins: 0,
    stars: save.stars ?? {},
    daily: save.daily ?? [],
    duels: save.duels ?? {},
    wordsFound: save.wordsFound ?? {},
    achievements: save.achievements ?? [],
    cleanWins: save.cleanWins ?? 0,
    chestsOpened: save.chestsOpened ?? 0,
    tutorialDone: save.tutorialDone ?? false,
    tourDone: save.tourDone ?? false,
    tipsSeen: save.tipsSeen ?? [],
    jokerTourDone: save.jokerTourDone ?? false,
    ...(save.starterHintsUsed !== undefined
      ? { starterHintsUsed: save.starterHintsUsed }
      : {}),
    ...(save.builderStars ? { builderStars: save.builderStars } : {}),
    ...(save.builderChestsOpened
      ? { builderChestsOpened: save.builderChestsOpened }
      : {}),
    ...(save.builderStats ? { builderStats: save.builderStats } : {}),
    ...(save.towerBest ? { towerBest: save.towerBest } : {}),
    ...(save.book ? { book: save.book } : {}),
    ...(save.friendsSeen ? { friendsSeen: save.friendsSeen } : {}),
  };
  const merged = mergeCloud(local, cloud);
  // Garantia extra: nada econômico muda, qualquer que seja a evolução de `mergeCloud`.
  return {
    ...merged,
    coins: local.coins,
    avatars: local.avatars,
    frames: local.frames,
    frame: local.frame,
    boards: local.boards,
    board: local.board,
    items: local.items,
    iapOrders: local.iapOrders,
    starterBought: local.starterBought,
    offerUntil: local.offerUntil,
    videoHints: local.videoHints,
    rewarded: local.rewarded,
    streak: local.streak,
    premium: local.premium,
  };
}

/** O jogador ainda não tem progresso que valha perguntar antes de trocar de conta. */
export function isBlankProgress(p: Player): boolean {
  return (
    Object.keys(p.stars).length === 0 &&
    (p.achievements ?? []).length === 0 &&
    Object.keys(p.builderStars ?? {}).length === 0 &&
    !p.tower?.best
  );
}
