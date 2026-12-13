/**
 * Tabuleiros à venda (temas de mesa): mudam a moldura em volta da grade, o cenário de fundo da
 * partida e as cores da grade. Mockup: docs/referencias/cosmeticos/temas-mesa-chatgpt.png; plano:
 * docs/planos/tabuleiros-a-venda.md. A arte da moldura de cada tema (centro e fundo transparentes,
 * esticada pelas bordas) fica em public/art/tabuleiros/temas/<id>.webp.
 */
import type { Player } from "../services/repository";

/**
 * Um tabuleiro por mundo da Aventura, na ordem do mapa (pedido do dono em 7/12/2026): nas fases de
 * cada mundo, quem não comprou tabuleiro joga com o do mundo; os dez também ficam à venda.
 */
export const BOARD_IDS = [
  "vila",
  "floresta",
  "deserto",
  "reino",
  "ilhas",
  "montanhas",
  "vulcao",
  "oceano",
  "nuvens",
  "estrelas",
] as const;
export type BoardId = (typeof BOARD_IDS)[number];

/** Preço de cada tabuleiro em moedas (os do mockup). */
export const BOARD_PRICES: Record<BoardId, number> = {
  vila: 200,
  floresta: 300,
  deserto: 400,
  reino: 550,
  ilhas: 400,
  montanhas: 450,
  vulcao: 500,
  oceano: 500,
  nuvens: 550,
  estrelas: 600,
};

/** Cenário de fundo da partida com o tema (a Vila usa o cenário de sempre). */
export const BOARD_SCENERY: Record<BoardId, string | undefined> = {
  vila: undefined,
  floresta: "/art/mundos/floresta.webp",
  deserto: "/art/mundos/deserto.webp",
  reino: "/art/mundos/reino.webp",
  ilhas: "/art/mundos/ilhas.webp",
  montanhas: "/art/mundos/montanhas.webp",
  vulcao: "/art/mundos/vulcao.webp",
  oceano: "/art/mundos/oceano.webp",
  nuvens: "/art/mundos/nuvens.webp",
  estrelas: "/art/mundos/estrelas.webp",
};

export const isBoardId = (v: unknown): v is BoardId =>
  typeof v === "string" && (BOARD_IDS as readonly string[]).includes(v);

/**
 * Quanto a moldura avança para fora da grade, em px, de cada lado (a grade encolhe isso para caber).
 * Vale com a arte desenhada a BOARD_FRAME_ART px por canto (ver .board-frame-art no board.css).
 */
export const BOARD_FRAME_INSET = 22;
/**
 * Quanto da moldura pode passar da borda do cartão, por cima da margem da tela: a grade reserva só
 * BOARD_FRAME_INSET − isto de cada lado e fica maior (diagramação de 7/12/2026).
 */
export const BOARD_FRAME_OVERHANG = 6;

/** Arte da moldura do tabuleiro (esticada pelas bordas em volta da grade). */
export const boardArt = (id: BoardId) => `/art/tabuleiros/temas/${id}.webp`;

/** Tabuleiros que o jogador já tem. */
export const ownedBoards = (p: Pick<Player, "boards">): BoardId[] =>
  (p.boards ?? []).filter(isBoardId);

export const ownsBoard = (p: Pick<Player, "boards">, id: BoardId) =>
  ownedBoards(p).includes(id);

/** Tabuleiro em uso (só vale se o jogador o tem); sem tema, o tabuleiro de sempre. */
export const currentBoard = (
  p: Pick<Player, "board" | "boards">,
): BoardId | undefined =>
  isBoardId(p.board) && ownsBoard(p, p.board) ? p.board : undefined;

/** O tabuleiro do mundo da Aventura (o id do mundo é o do tabuleiro). */
export const worldBoard = (world: string | undefined): BoardId | undefined =>
  isBoardId(world) ? world : undefined;

/**
 * Tabuleiro da partida: o comprado em uso vence; sem ele, nas fases da Aventura, o do mundo
 * (`world` só vem nas fases do mapa; no duelo, casual, diário e torre fica o de sempre).
 */
export const boardInPlay = (
  p: Pick<Player, "board" | "boards">,
  world?: string,
): BoardId | undefined => currentBoard(p) ?? worldBoard(world);

/** Compra o tabuleiro e já passa a usá-lo. Sem moedas ou já comprado, nada muda. */
export function buyBoard(p: Player, id: BoardId): Player {
  const price = BOARD_PRICES[id];
  if (ownsBoard(p, id) || p.coins < price) return p;
  return {
    ...p,
    coins: p.coins - price,
    boards: [...ownedBoards(p), id],
    board: id,
  };
}

/** Passa a usar um tabuleiro que já tem (ou o de sempre, com `undefined`). */
export function wearBoard(p: Player, id: BoardId | undefined): Player {
  if (id && !ownsBoard(p, id)) return p;
  return { ...p, board: id };
}
