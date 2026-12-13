/**
 * Fim antecipado do Construtor: tabuleiro cheio, tabuleiro bloqueado (provado pela estrutura) e
 * "ninguém tem jogada" (provado pela busca). Nunca encerra com uma busca incompleta.
 *
 * - Nível 1 (capacidade): casas cheias/vazias. Cheio encerra; vazio sozinho nunca prova nada.
 * - Nível 2 (estrutura): toda jogada põe ao menos uma peça numa casa de conexão (vazia e vizinha
 *   de uma letra). Na direção D da jogada, essa peça forma a palavra perpendicular a D, que precisa
 *   existir. Se em TODA casa de conexão, nas DUAS direções, nenhuma letra do alfabeto forma uma
 *   perpendicular válida, não existe jogada possível, com qualquer mão e qualquer saco.
 * - Nível 3 (jogadas): o gerador do bot procura a 1ª jogada válida com a mão dada; se o tempo
 *   acabar antes, a resposta é "unknown".
 */
import { cellKey, connectCells, parseKey } from "./board.ts";
import { ALPHABET } from "./dawg.ts";
import type { DawgValidator } from "./dictionary.ts";
import { generateMoves } from "./movegen.ts";
import type {
  Board,
  BuilderConfig,
  BuilderState,
  EndSummary,
  Tile,
  WordValidator,
} from "./types.ts";

export type MoveAvailability = "available" | "impossible" | "unknown";

export interface BoardCapacity {
  total: number;
  occupied: number;
  empty: number;
  /** 0..100 */
  fillPct: number;
}

export function boardCapacity(board: Board): BoardCapacity {
  const total = board.size * board.size;
  const occupied = Object.keys(board.tiles).length;
  return {
    total,
    occupied,
    empty: total - occupied,
    fillPct: Math.round((100 * occupied) / total),
  };
}

export const isBoardFull = (board: Board) => boardCapacity(board).empty === 0;

/** Letras já no tabuleiro numa linha, antes e depois de (r, c), na direção (dr, dc). */
function around(board: Board, r: number, c: number, dr: number, dc: number) {
  let before = "";
  for (let k = 1; ; k++) {
    const t = board.tiles[cellKey(r - dr * k, c - dc * k)];
    if (!t) break;
    before = t.letter + before;
  }
  let after = "";
  for (let k = 1; ; k++) {
    const t = board.tiles[cellKey(r + dr * k, c + dc * k)];
    if (!t) break;
    after += t.letter;
  }
  return { before, after };
}

/**
 * A casa aceita alguma letra do alfabeto numa jogada na direção `dir`? Olha só a palavra
 * perpendicular (a única que a peça desta casa forma fora da linha da jogada).
 */
function cellOpen(
  board: Board,
  key: string,
  dir: "H" | "V",
  dict: WordValidator,
): boolean {
  const [r, c] = parseKey(key);
  // jogada horizontal → perpendicular vertical, e vice-versa
  const [dr, dc] = dir === "H" ? [1, 0] : [0, 1];
  const { before, after } = around(board, r, c, dr, dc);
  if (!before && !after) return true; // nada em volta na perpendicular: qualquer letra serve
  for (const l of ALPHABET) if (dict.has(before + l + after)) return true;
  return false;
}

/**
 * Bloqueio estrutural comprovado: nenhuma casa de conexão aceita letra em nenhuma das duas
 * direções. Vale para qualquer mão e qualquer saco (encerra mesmo com letras sobrando).
 */
export function isStructurallyBlocked(
  board: Board,
  dict: WordValidator,
): boolean {
  if (isBoardFull(board)) return true;
  const frontier = connectCells(board);
  if (!frontier.length) return Object.keys(board.tiles).length > 0;
  return !frontier.some(
    (k) => cellOpen(board, k, "H", dict) || cellOpen(board, k, "V", dict),
  );
}

/**
 * Existe ao menos uma jogada válida para esta mão? Para na primeira que achar. Se o tempo acabar
 * antes de olhar tudo, "unknown" (nunca "impossible").
 */
export function moveAvailability(
  board: Board,
  rack: Tile[],
  dict: DawgValidator,
  config: Pick<
    BuilderConfig,
    "rackSize" | "fullRackBonus" | "multiWordBonus" | "minWordLength"
  >,
  budgetMs = 400,
  /** Máximo de peças numa jogada (com as letras que sobram, o tamanho da mão). */
  maxTiles = rack.length,
): MoveAvailability {
  if (!rack.length) return "impossible";
  if (isStructurallyBlocked(board, dict)) return "impossible";
  const report = { timedOut: false };
  const found = generateMoves(board, rack, dict, config, {
    maxCandidates: 1,
    budgetMs,
    report,
    maxTiles: Math.min(maxTiles, config.rackSize, rack.length),
  });
  if (found.length) return "available";
  return report.timedOut ? "unknown" : "impossible";
}

/** Motivo do fim antecipado que a estrutura do tabuleiro já prova (sem olhar as mãos). */
export function structuralEnd(
  board: Board,
  dict: WordValidator | null,
): "board_full" | "board_blocked" | null {
  if (isBoardFull(board)) return "board_full";
  if (dict && isStructurallyBlocked(board, dict)) return "board_blocked";
  return null;
}

/**
 * As letras que sobram (todas as mãos + o saco) ainda formam alguma jogada? Qualquer mão que um
 * jogador possa ter daqui em diante (trocando ou repondo) sai desse conjunto, e uma jogada usa no
 * máximo `rackSize` peças de uma mão: se nem o conjunto inteiro forma jogada, nenhuma troca resolve.
 */
export function leftoverAvailability(
  state: BuilderState,
  dict: DawgValidator,
  budgetMs = 400,
): MoveAvailability {
  const pool = [...state.racks.flat(), ...state.bag];
  return moveAvailability(
    state.board,
    pool,
    dict,
    state.config,
    budgetMs,
    state.config.rackSize,
  );
}

/**
 * Ninguém consegue mais jogar, COMPROVADO:
 * - saco vazio: nenhuma das mãos atuais tem jogada;
 * - saco com letras: nem juntando todas as letras que sobram (mãos + saco) dá para formar palavra.
 * Busca incompleta ("unknown") nunca conta como prova. Precisa das mãos e do saco: offline roda no
 * Worker, online só no servidor.
 */
export function nobodyCanPlay(
  state: BuilderState,
  dict: DawgValidator,
  budgetMs = 400,
): boolean {
  if (state.status !== "playing") return false;
  if (state.bag.length === 0)
    return state.racks.every(
      (r) =>
        moveAvailability(state.board, r, dict, state.config, budgetMs) ===
        "impossible",
    );
  return leftoverAvailability(state, dict, budgetMs) === "impossible";
}

/** Resumo do fim para o histórico e para o balanceamento (tamanho do tabuleiro x peças). */
export function endSummary(state: BuilderState): EndSummary {
  const cap = boardCapacity(state.board);
  return {
    reason: state.endReason ?? "",
    tilesUsed: cap.occupied,
    bagLeft: state.bag.length,
    emptyCells: cap.empty,
    fillPct: cap.fillPct,
    turns: state.turnNumber,
    scorelessTurns: state.scorelessTotal ?? 0,
  };
}
