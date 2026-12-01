/**
 * Molduras de perfil: o primeiro jeito de gastar moedas que não mexe na partida. A moldura fica em
 * volta do avatar no duelo (o rival vê), no perfil, na busca de oponente e no card da tela inicial.
 * Mockup aprovado pelo dono em 26/11/2026: docs/referencias/cosmeticos/molduras-perfil-chatgpt.png;
 * a arte de cada uma (fundo transparente) fica em public/art/molduras/<id>.webp.
 */
import type { Player } from "../services/repository";

/** Molduras clássicas (a primeira leva, 26/11/2026). */
export const CLASSIC_FRAMES = [
  "bronze",
  "prata",
  "floresta",
  "deserto",
  "ilhas",
  "ouro",
  "coroa",
  "lendaria",
] as const;
/**
 * Molduras rústicas (a segunda leva, 27/11/2026, pedida pelo dono para o público masculino: metal,
 * fogo, pedra, dragão). Mesmo formato das clássicas; sem caveiras nem sangue (classificação livre).
 */
export const RUSTIC_FRAMES = [
  "ferro",
  "cacador",
  "runica",
  "tempestade",
  "lava",
  "fogo",
  "dragao",
  "cavaleiro",
] as const;
/**
 * Molduras de Natal (pedidas pelo dono em 30/11/2026): à venda só até 6 de janeiro
 * (`christmasOnSale`); quem comprou continua com elas depois.
 */
export const CHRISTMAS_FRAMES = [
  "natal-guirlanda",
  "natal-bengala",
  "natal-flocos",
  "natal-luzinhas",
  "natal-presente",
  "natal-pinheiro",
] as const;
export const FRAME_IDS = [
  ...CLASSIC_FRAMES,
  ...RUSTIC_FRAMES,
  ...CHRISTMAS_FRAMES,
] as const;
/** Fim da venda dos itens de Natal: o fim do dia 6 de janeiro de 2027, no horário do aparelho. */
export const CHRISTMAS_UNTIL = new Date(2027, 0, 7).getTime();
export const christmasOnSale = (now = Date.now()) => now < CHRISTMAS_UNTIL;
export type FrameId = (typeof FRAME_IDS)[number];

/** Preço de cada moldura em moedas (do mockup: da mais simples à lendária). */
export const FRAME_PRICES: Record<FrameId, number> = {
  bronze: 100,
  prata: 130,
  floresta: 160,
  deserto: 200,
  ilhas: 200,
  ouro: 230,
  coroa: 260,
  lendaria: 330,
  ferro: 130,
  cacador: 160,
  runica: 200,
  tempestade: 230,
  lava: 260,
  fogo: 290,
  dragao: 290,
  cavaleiro: 330,
  "natal-guirlanda": 200,
  "natal-bengala": 200,
  "natal-flocos": 200,
  "natal-luzinhas": 200,
  "natal-presente": 200,
  "natal-pinheiro": 200,
};

/**
 * Quanto do quadrado da arte é o furo do meio (diâmetro do furo ÷ lado), medido em cada arquivo:
 * a moldura é desenhada maior que o avatar nessa proporção para o rosto caber no furo.
 */
export const FRAME_HOLE: Record<FrameId, number> = {
  bronze: 0.7,
  prata: 0.606,
  floresta: 0.636,
  deserto: 0.536,
  ilhas: 0.547,
  ouro: 0.601,
  coroa: 0.47,
  lendaria: 0.503,
  ferro: 0.586,
  cacador: 0.556,
  runica: 0.517,
  tempestade: 0.524,
  lava: 0.526,
  fogo: 0.529,
  dragao: 0.538,
  cavaleiro: 0.512,
  "natal-guirlanda": 0.57,
  "natal-bengala": 0.62,
  "natal-flocos": 0.56,
  "natal-luzinhas": 0.615,
  "natal-presente": 0.56,
  "natal-pinheiro": 0.56,
};

export const isFrameId = (v: unknown): v is FrameId =>
  typeof v === "string" && (FRAME_IDS as readonly string[]).includes(v);

/** Arte da moldura (aro com o centro vazio, fundo transparente). */
export const frameArt = (id: FrameId) => `/art/molduras/${id}.webp`;

/** Molduras que o jogador já tem. */
export const ownedFrames = (p: Pick<Player, "frames">): FrameId[] =>
  (p.frames ?? []).filter(isFrameId);

export const ownsFrame = (p: Pick<Player, "frames">, id: FrameId) =>
  ownedFrames(p).includes(id);

/** Moldura em uso (só vale se o jogador a tem). */
export const currentFrame = (
  p: Pick<Player, "frame" | "frames">,
): FrameId | undefined =>
  isFrameId(p.frame) && ownsFrame(p, p.frame) ? p.frame : undefined;

/** Compra a moldura e já passa a usá-la. Sem moedas ou já comprada, nada muda. */
export function buyFrame(p: Player, id: FrameId): Player {
  const price = FRAME_PRICES[id];
  if (ownsFrame(p, id) || p.coins < price) return p;
  return {
    ...p,
    coins: p.coins - price,
    frames: [...ownedFrames(p), id],
    frame: id,
  };
}

/** Passa a usar uma moldura que já tem (ou nenhuma, com `undefined`). */
export function wearFrame(p: Player, id: FrameId | undefined): Player {
  if (id && !ownsFrame(p, id)) return p;
  return { ...p, frame: id };
}
