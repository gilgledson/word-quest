/**
 * Dica do Construtor: uma jogada possível com a mão do jogador e o tabuleiro (só o que ele vê).
 * Prefere palavras comuns da língua (o mesmo vocabulário do bot): a dica nunca sugere sigla ou
 * palavra rara. Sem palavra comum, tenta o dicionário completo. A jogada sugerida é validada pela
 * mesma `analyzeMove` de uma jogada do jogador.
 */
import { generateMoves, type Candidate } from "./movegen.ts";
import { moveAvailability, type MoveAvailability } from "./endgame.ts";
import type { DawgValidator } from "./dictionary.ts";
import type { Board, BuilderConfig, Placement, Tile } from "./types.ts";

type Rules = Pick<
  BuilderConfig,
  "rackSize" | "fullRackBonus" | "multiWordBonus" | "minWordLength"
>;

export type HintResult =
  | {
      kind: "move";
      placements: Placement[];
      /** Palavras formadas (a principal primeiro) e os pontos da jogada. */
      words: string[];
      score: number;
    }
  | { kind: "none" }
  | { kind: "unknown" };

/** A melhor jogada (mais pontos; empate: a palavra principal mais longa). */
function best(moves: Candidate[]): Candidate | undefined {
  let top: Candidate | undefined;
  for (const m of moves) {
    if (m.analysis.error) continue;
    if (
      !top ||
      m.analysis.score > top.analysis.score ||
      (m.analysis.score === top.analysis.score &&
        (m.analysis.words[0]?.text.length ?? 0) >
          (top.analysis.words[0]?.text.length ?? 0))
    )
      top = m;
  }
  return top;
}

export function suggestMove(
  board: Board,
  rack: Tile[],
  common: DawgValidator,
  full: DawgValidator,
  rules: Rules,
  budgetMs = 1200,
): HintResult {
  if (!rack.length) return { kind: "none" };
  for (const dict of common === full ? [full] : [common, full]) {
    const report = { timedOut: false };
    const pick = best(
      generateMoves(board, rack, dict, rules, {
        budgetMs,
        report,
        maxCandidates: 400,
      }),
    );
    // a jogada também precisa valer no dicionário completo (é ele que valida o Confirmar)
    if (pick && pick.analysis.words.every((w) => full.has(w.text)))
      return {
        kind: "move",
        placements: pick.placements,
        words: pick.analysis.words.map((w) => w.text),
        score: pick.analysis.score,
      };
  }
  const left = moveAvailability(board, rack, full, rules, budgetMs);
  return left === "impossible" ? { kind: "none" } : { kind: "unknown" };
}

/** O jogador tem ao menos uma jogada? (dicionário completo; "unknown" se o tempo acabar) */
export function rackAvailability(
  board: Board,
  rack: Tile[],
  full: DawgValidator,
  rules: Rules,
  budgetMs = 1500,
): MoveAvailability {
  return moveAvailability(board, rack, full, rules, budgetMs);
}
