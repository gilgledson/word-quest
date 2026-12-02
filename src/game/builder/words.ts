/**
 * Validação de jogadas: posição das peças novas e TODAS as palavras que elas formam, na horizontal e
 * na vertical. É a mesma função para o jogador, o bot e a Cloud Function (validação definitiva).
 *
 * Regras:
 * - toda peça nova dentro do tabuleiro, numa casa vazia, vinda da mão (sem repetir);
 * - peças novas na mesma linha ou coluna, sem buraco entre elas (as casas do meio já ocupadas valem);
 * - ligada (em cima/embaixo/dos lados, nunca só na diagonal) a alguma peça já no tabuleiro;
 * - forma ao menos 1 palavra de 2+ letras;
 * - toda sequência contínua de 2+ letras que passa por uma peça nova existe no dicionário
 *   (a principal e as cruzadas; letra sozinha não é palavra).
 * Qualquer falha recusa a jogada inteira, sem mudar nada.
 */
import { cellKey, inside, parseKey } from "./board.ts";
import type {
  Board,
  BuilderConfig,
  Direction,
  FormedWord,
  MoveError,
  Placement,
  Tile,
  WordValidator,
} from "./types.ts";

export interface PlacedTile extends Placement {
  tile: Tile;
}

export interface MoveAnalysis {
  /** null = jogada válida. */
  error: MoveError | null;
  words: FormedWord[];
  /** Pontos das palavras + bônus (0 se a jogada não for válida). */
  score: number;
  /** Bônus por usar a mão inteira. */
  bonus: number;
  /** Bônus de combinação (palavras a mais formadas na mesma jogada). */
  combo?: number;
  cells: string[];
}

const LETTER_MULT: Record<string, number> = { "2L": 2, "3L": 3 };
const WORD_MULT: Record<string, number> = { "2P": 2, "3P": 3 };

/** Pontos de uma sequência: multiplicadores só nas casas que receberam peça agora. */
export function scoreCells(
  board: Board,
  cells: string[],
  fresh: Map<string, Tile>,
): number {
  let sum = 0;
  let mult = 1;
  for (const k of cells) {
    const newTile = fresh.get(k);
    const tile = newTile ?? board.tiles[k];
    if (!tile) continue;
    const prem = newTile ? board.premiums[k] : undefined;
    sum += tile.points * (prem ? (LETTER_MULT[prem] ?? 1) : 1);
    if (prem && WORD_MULT[prem]) mult *= WORD_MULT[prem];
  }
  return sum * mult;
}

/**
 * Todas as sequências contínuas (2+ letras) na horizontal e na vertical que passam por alguma peça
 * nova, lidas num tabuleiro temporário (o oficial não muda). Sem repetir: a chave é direção + início
 * + fim, nunca o texto (CASA em dois lugares são duas palavras).
 */
export function extractAffectedWords(
  board: Board,
  placed: PlacedTile[],
  validator: WordValidator | null,
  minWordLength = 2,
): FormedWord[] {
  const fresh = new Map(placed.map((p) => [cellKey(p.row, p.col), p.tile]));
  const at = (r: number, c: number) =>
    fresh.get(cellKey(r, c)) ?? board.tiles[cellKey(r, c)];
  const seen = new Map<string, FormedWord>();
  for (const p of placed) {
    for (const dir of ["H", "V"] as Direction[]) {
      const [dr, dc] = dir === "H" ? [0, 1] : [1, 0];
      let r = p.row;
      let c = p.col;
      while (inside(board.size, r - dr, c - dc) && at(r - dr, c - dc)) {
        r -= dr;
        c -= dc;
      }
      const start: [number, number] = [r, c];
      const cells: string[] = [];
      let text = "";
      while (inside(board.size, r, c) && at(r, c)) {
        cells.push(cellKey(r, c));
        text += at(r, c)!.letter;
        r += dr;
        c += dc;
      }
      if (cells.length < 2) continue; // letra sozinha não é palavra
      const end = parseKey(cells[cells.length - 1]);
      const key = `${dir}:${start.join(",")}:${end.join(",")}`;
      if (seen.has(key)) continue;
      const valid =
        text.length >= minWordLength &&
        (validator ? validator.has(text) : false);
      seen.set(key, {
        key,
        dir,
        start,
        end,
        text,
        cells,
        valid,
        score: scoreCells(board, cells, fresh),
      });
    }
  }
  return [...seen.values()];
}

/** Erro de posição (antes de olhar o dicionário), ou null. */
export function placementError(
  board: Board,
  placed: PlacedTile[],
): MoveError | null {
  if (!placed.length) return "empty";
  const ids = new Set<string>();
  const cells = new Set<string>();
  for (const p of placed) {
    if (!inside(board.size, p.row, p.col)) return "out_of_board";
    const k = cellKey(p.row, p.col);
    if (board.tiles[k]) return "occupied";
    if (ids.has(p.tileId) || cells.has(k)) return "duplicate_tile";
    ids.add(p.tileId);
    cells.add(k);
  }
  const rows = new Set(placed.map((p) => p.row));
  const cols = new Set(placed.map((p) => p.col));
  if (rows.size > 1 && cols.size > 1) return "not_aligned";
  // sem buraco: do primeiro ao último, toda casa tem peça nova ou antiga
  const horizontal =
    rows.size === 1 && placed.length > 1 ? true : cols.size !== 1;
  const line = horizontal ? placed.map((p) => p.col) : placed.map((p) => p.row);
  const fixed = horizontal ? placed[0].row : placed[0].col;
  for (let i = Math.min(...line); i <= Math.max(...line); i++) {
    const k = horizontal ? cellKey(fixed, i) : cellKey(i, fixed);
    if (!cells.has(k) && !board.tiles[k]) return "gap";
  }
  // ligada ao que já está no tabuleiro (só ortogonal; diagonal não liga)
  const hasTiles = Object.keys(board.tiles).length > 0;
  if (hasTiles) {
    const touches = placed.some((p) =>
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dr, dc]) => board.tiles[cellKey(p.row + dr, p.col + dc)]),
    );
    if (!touches) return "disconnected";
  } else {
    const mid = (board.size - 1) / 2;
    if (!cells.has(cellKey(mid, mid))) return "disconnected";
  }
  return null;
}

/**
 * Analisa a jogada inteira: posição, palavras afetadas, validade e pontos. Não muda nada.
 * `rack` confere que as peças são do jogador.
 */
export function analyzeMove(
  board: Board,
  rack: Tile[],
  placements: Placement[],
  validator: WordValidator | null,
  config: Pick<
    BuilderConfig,
    "rackSize" | "fullRackBonus" | "multiWordBonus" | "minWordLength"
  >,
): MoveAnalysis {
  const byId = new Map(rack.map((t) => [t.id, t]));
  const empty: MoveAnalysis = {
    error: null,
    words: [],
    score: 0,
    bonus: 0,
    cells: [],
  };
  const placed: PlacedTile[] = [];
  for (const p of placements) {
    const tile = byId.get(p.tileId);
    if (!tile) return { ...empty, error: "not_in_rack" };
    placed.push({ ...p, tile });
  }
  const cells = placed.map((p) => cellKey(p.row, p.col));
  const posError = placementError(board, placed);
  if (
    posError === "empty" ||
    posError === "out_of_board" ||
    posError === "occupied" ||
    posError === "duplicate_tile"
  )
    return { ...empty, error: posError, cells };
  const words = extractAffectedWords(
    board,
    placed,
    validator,
    config.minWordLength,
  );
  if (posError) return { error: posError, words, score: 0, bonus: 0, cells };
  if (!words.length)
    return { error: "no_word", words, score: 0, bonus: 0, cells };
  if (words.some((w) => !w.valid))
    return { error: "invalid_word", words, score: 0, bonus: 0, cells };
  const bonus = placed.length >= config.rackSize ? config.fullRackBonus : 0;
  // combinação: cada palavra além da primeira formada na mesma jogada vale um bônus
  const combo = Math.max(0, words.length - 1) * (config.multiWordBonus ?? 0);
  const score = words.reduce((a, w) => a + w.score, 0) + bonus + combo;
  return { error: null, words, score, bonus, combo, cells };
}
