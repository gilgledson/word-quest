/**
 * Gerador de jogadas (estilo Appel–Jacobson): âncoras + verificação cruzada por casa + caminhada no
 * DAWG. Só usa o tabuleiro (público) e a mão de quem joga. Cada candidata ainda passa pela mesma
 * `analyzeMove` do jogador humano, então o bot nunca joga palavra inválida.
 */
import { cellKey } from "./board.ts";
import { Dawg, letterIndex } from "./dawg.ts";
import type { Board, BuilderConfig, Placement, Tile } from "./types.ts";
import type { MoveAnalysis } from "./words.ts";
import { analyzeMove } from "./words.ts";
import type { DawgValidator } from "./dictionary.ts";

export interface Candidate {
  placements: Placement[];
  analysis: MoveAnalysis;
}

export interface GenLimits {
  /** Para quando achar este tanto de jogadas (0 = sem limite). */
  maxCandidates?: number;
  /** Tempo máximo (ms). */
  budgetMs?: number;
  /** Maior número de peças por jogada. */
  maxTiles?: number;
}

const now = () =>
  typeof performance !== "undefined" ? performance.now() : Date.now();

export function generateMoves(
  board: Board,
  rack: Tile[],
  validator: DawgValidator,
  config: Pick<BuilderConfig, "rackSize" | "fullRackBonus" | "minWordLength">,
  limits: GenLimits = {},
): Candidate[] {
  const dawg = validator.dawg;
  const size = board.size;
  const maxTiles = limits.maxTiles ?? rack.length;
  const deadline = limits.budgetMs ? now() + limits.budgetMs : Infinity;
  const out: Candidate[] = [];
  const seen = new Set<string>();
  let stop = false;
  // mão por letra
  const pool = new Map<string, Tile[]>();
  for (const t of rack) pool.set(t.letter, [...(pool.get(t.letter) ?? []), t]);
  const hasTiles = Object.keys(board.tiles).length > 0;

  for (const dir of ["H", "V"] as const) {
    const pos = (line: number, i: number) =>
      (dir === "H" ? [line, i] : [i, line]) as [number, number];
    const letterAt = (line: number, i: number) => {
      if (i < 0 || i >= size) return undefined;
      const [r, c] = pos(line, i);
      return board.tiles[cellKey(r, c)]?.letter;
    };
    // letras que cabem numa casa vazia sem formar perpendicular inválida (null = qualquer)
    const crossCheck = (line: number, i: number): Set<string> | null => {
      const [r, c] = pos(line, i);
      const [dr, dc] = dir === "H" ? [1, 0] : [0, 1];
      let before = "";
      for (let k = 1; ; k++) {
        const l = board.tiles[cellKey(r - dr * k, c - dc * k)]?.letter;
        if (!l) break;
        before = l + before;
      }
      let after = "";
      for (let k = 1; ; k++) {
        const l = board.tiles[cellKey(r + dr * k, c + dc * k)]?.letter;
        if (!l) break;
        after += l;
      }
      if (!before && !after) return null;
      const ok = new Set<string>();
      for (const letter of pool.keys())
        if (dawg.has(before + letter + after)) ok.add(letter);
      return ok;
    };
    for (let line = 0; line < size && !stop; line++) {
      const checks: (Set<string> | null)[] = [];
      const anchor: boolean[] = [];
      for (let i = 0; i < size; i++) {
        const [r, c] = pos(line, i);
        const filled = !!board.tiles[cellKey(r, c)];
        checks.push(filled ? null : crossCheck(line, i));
        const near = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([a, b]) => board.tiles[cellKey(r + a, c + b)]);
        const mid = (size - 1) / 2;
        anchor.push(!filled && (hasTiles ? near : r === mid && c === mid));
      }
      const placed: Placement[] = [];
      const record = () => {
        if (!placed.length) return;
        const id = placed
          .map((p) => `${p.row},${p.col},${p.tileId}`)
          .sort()
          .join("|");
        const sig = placed
          .map(
            (p) =>
              `${p.row},${p.col},${rack.find((t) => t.id === p.tileId)!.letter}`,
          )
          .sort()
          .join("|");
        if (seen.has(sig) || seen.has(id)) return;
        seen.add(sig);
        const analysis = analyzeMove(board, rack, placed, validator, config);
        if (analysis.error) return;
        out.push({ placements: [...placed], analysis });
        if (limits.maxCandidates && out.length >= limits.maxCandidates)
          stop = true;
      };
      const tick = () => {
        if (now() > deadline) stop = true;
        return stop;
      };
      const extendRight = (
        node: number,
        word: boolean,
        i: number,
        anchorAt: number,
      ) => {
        if (tick()) return;
        const existing = letterAt(line, i);
        if (existing) {
          const e = dawg.edge(node, letterIndex(existing));
          if (e >= 0)
            extendRight(Dawg.target(e), Dawg.terminal(e), i + 1, anchorAt);
          return;
        }
        if (word && i > anchorAt) record();
        if (i >= size || placed.length >= maxTiles) return;
        const allowed = checks[i];
        for (const e of dawg.edges(node)) {
          const l = Dawg.letter(e);
          if (allowed && !allowed.has(l)) continue;
          const tiles = pool.get(l);
          if (!tiles?.length) continue;
          const t = tiles.pop()!;
          const [r, c] = pos(line, i);
          placed.push({ tileId: t.id, row: r, col: c });
          extendRight(Dawg.target(e), Dawg.terminal(e), i + 1, anchorAt);
          placed.pop();
          tiles.push(t);
          if (stop) return;
        }
      };
      for (let a = 0; a < size && !stop; a++) {
        if (!anchor[a]) continue;
        if (letterAt(line, a - 1)) {
          // prefixo já no tabuleiro à esquerda
          let s = a - 1;
          while (letterAt(line, s - 1)) s--;
          let node = dawg.root;
          let word = false;
          let ok = true;
          for (let i = s; i < a; i++) {
            const e = dawg.edge(node, letterIndex(letterAt(line, i)!));
            if (e < 0) {
              ok = false;
              break;
            }
            node = Dawg.target(e);
            word = Dawg.terminal(e);
          }
          if (ok) extendRight(node, word, a, a);
        } else {
          let limit = 0;
          while (
            a - limit - 1 >= 0 &&
            !anchor[a - limit - 1] &&
            !letterAt(line, a - limit - 1)
          )
            limit++;
          // para cada tamanho k da parte esquerda, ela começa em a - k
          for (let k = 0; k <= Math.min(limit, maxTiles - 1) && !stop; k++) {
            if (k === 0) extendRight(dawg.root, false, a, a);
            else leftPartExact(dawg.root, k, a - k, a);
          }
        }
      }
      // parte esquerda com exatamente k peças, de `from` até a casa antes da âncora
      function leftPartExact(
        node: number,
        k: number,
        from: number,
        anchorAt: number,
      ) {
        if (stop) return;
        if (k === 0) {
          extendRight(node, false, anchorAt, anchorAt);
          return;
        }
        for (const e of dawg.edges(node)) {
          const l = Dawg.letter(e);
          const tiles = pool.get(l);
          if (!tiles?.length) continue;
          const t = tiles.pop()!;
          const [r, c] = pos(line, from);
          placed.push({ tileId: t.id, row: r, col: c });
          leftPartExact(Dawg.target(e), k - 1, from + 1, anchorAt);
          placed.pop();
          tiles.push(t);
          if (stop) return;
        }
      }
    }
  }
  return out;
}

/** Há alguma jogada válida para esta mão? (fim por "sem jogadas possíveis") */
export function hasAnyMove(
  board: Board,
  rack: Tile[],
  validator: DawgValidator,
  config: Pick<BuilderConfig, "rackSize" | "fullRackBonus" | "minWordLength">,
): boolean {
  if (!rack.length) return false;
  return (
    generateMoves(board, rack, validator, config, {
      maxCandidates: 1,
      budgetMs: 1500,
    }).length > 0
  );
}
