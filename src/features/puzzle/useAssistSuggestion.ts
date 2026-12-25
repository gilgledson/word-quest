import { useEffect, useRef, useState } from "react";
import {
  moveSuggestion,
  suggestionValid,
  type PlaceSuggestion,
} from "../../game/engine/moveSuggestion";
import type { Puzzle, Session } from "../../game/crossword-engine";

export type LiveSuggestion = PlaceSuggestion & { id: string };

/**
 * Sugestão da assistência automática na partida. A mesma sugestão fica enquanto vale (a casa
 * vazia e a peça no banco); quando deixa de valer, some no mesmo desenho (os destaques e a mão
 * param na hora) e uma nova é calculada, com um `id` novo (`suggestion_id` na medição).
 *
 * A cada vez do jogador (`turnKey`) ela é refeita: a que ficou da vez anterior foi escolhida com o
 * banco de antes da reposição e podia apontar outra palavra (Playgama, 24/12/2026: na 3ª jogada da
 * fase 1 a pista escolhida era uma e a peça que brilhava servia a outra; quem a tocava errava).
 *
 * Limite de revelação: cada sugestão conta UMA letra na sua palavra a partir da etapa 2 (`reveal`),
 * mesmo passando pelas etapas 3 e 4; as palavras que chegaram ao limite ficam para depois.
 */
export function useAssistSuggestion(o: {
  enabled: boolean;
  puzzle: Puzzle | undefined;
  session: Session | undefined;
  sessionKey: string;
  /** Palavra escolhida pelo jogador: vem primeiro, se tiver jogada. */
  prefer?: string;
  /** Muda a cada vez do jogador: a sugestão da vez anterior não é reaproveitada. */
  turnKey?: string | number;
}) {
  const { enabled, puzzle, session, sessionKey, prefer, turnKey } = o;
  const revealed = useRef(new Map<string, number>());
  const counted = useRef(new Set<string>());
  const seq = useRef(0);
  const [current, setCurrent] = useState<LiveSuggestion>();
  const turn = useRef(turnKey);
  useEffect(() => {
    revealed.current = new Map();
    counted.current = new Set();
    seq.current = 0;
    setCurrent(undefined);
  }, [sessionKey]);
  useEffect(() => {
    if (!enabled || !puzzle || !session) {
      setCurrent(undefined);
      return;
    }
    const sameTurn = turn.current === turnKey;
    turn.current = turnKey;
    const valid = sameTurn && !!current && suggestionValid(current, session);
    if (valid && (!prefer || current.wordId === prefer)) return;
    const next = moveSuggestion(puzzle, session, {
      prefer,
      revealed: revealed.current,
    });
    if (!next) {
      setCurrent(undefined);
      return;
    }
    if (
      valid &&
      next.wordId === current.wordId &&
      next.cell === current.cell &&
      next.tile === current.tile
    )
      return;
    seq.current += 1;
    setCurrent({ ...next, id: `${sessionKey}:${seq.current}` });
  }, [
    enabled,
    puzzle,
    session,
    session?.letters,
    session?.rack,
    sessionKey,
    prefer,
    turnKey,
    current,
  ]);
  const live =
    enabled && current && session && suggestionValid(current, session)
      ? current
      : undefined;
  return {
    suggestion: live,
    /** A sugestão mostrou a letra (etapa 2 ou mais): conta no limite da palavra, uma vez só. */
    reveal: (s: LiveSuggestion) => {
      if (counted.current.has(s.id)) return;
      counted.current.add(s.id);
      revealed.current.set(s.wordId, (revealed.current.get(s.wordId) ?? 0) + 1);
    },
  };
}
