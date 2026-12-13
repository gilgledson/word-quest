/**
 * Medição da primeira palavra livre (a primeira jogada sem o tutorial guiado). Mede tanto se o
 * jogador acertou alguma palavra sozinho quanto se a pista escolhida para ele (`tutorialPick`) foi a
 * que ele resolveu (`completed_initial_word`).
 */
export type FreeWordAttempt = {
  startedAt: number;
  initialWordId: string;
  initialLength: number;
  initialEmpty: number;
  /** Outras pistas em que o jogador pôs letra (as trocas). */
  otherWords: Set<string>;
  /** Letras erradas confirmadas até aqui. */
  wrong: number;
  switches: number;
  hint: boolean;
  nudge: boolean;
};

export function freeWordParams(
  a: FreeWordAttempt,
  done?: { length: number; initial: boolean },
  now = Date.now(),
): Record<string, string | number | boolean> {
  return {
    initial_word_length: a.initialLength,
    initial_empty_cells: a.initialEmpty,
    duration_ms: Math.max(0, now - a.startedAt),
    wrong_attempts: a.wrong,
    word_switches: a.switches,
    hint_used: a.hint,
    nudge_shown: a.nudge,
    ...(done
      ? {
          completed_word_length: done.length,
          completed_initial_word: done.initial,
        }
      : {}),
  };
}
