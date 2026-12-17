/**
 * Progresso do Construtor de Palavras guardado no jogador (no aparelho e no save da nuvem):
 * partidas offline em andamento, estatísticas e recompensas já creditadas.
 */
import type { BuilderState, PresetId } from "./types";

export type BuilderKind =
  "adventure" | "casual" | "solo" | "tutorial" | "online-bot" | "online";

/** Partida offline guardada (volta exatamente onde parou ao reabrir o app). */
export interface LocalBuilderGame {
  kind: BuilderKind;
  state: BuilderState;
  /** Fase da trilha (aventura). */
  levelId?: string;
  /** Rival (id de opponents) ou nome fictício na busca online que caiu para bot. */
  opponent?: string;
  /** Índice do jogador humano (0 ou 1). */
  me: number;
  preset?: PresetId;
  createdAt: number;
  /** O aviso "FASE FINAL!" já apareceu nesta partida. */
  finalAnnounced?: boolean;
  /** Resultado já pago (uma vez só). */
  settled?: boolean;
  /** Dicas já usadas nesta partida (preço crescente e limite em `economy.hint`). */
  hints?: number;
  /** Tutorial: etapa atual (1..5). */
  tutorialStep?: number;
  /** Busca online que caiu para o bot: nome e avatar mostrados no lugar do rival do jogo. */
  rivalSeat?: { name: string; avatar: string };
}

export interface BuilderStats {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  words: number;
  longestWord: string;
  bestMove: number;
  bestScore: number;
}
export const emptyBuilderStats = (): BuilderStats => ({
  played: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  words: 0,
  longestWord: "",
  bestMove: 0,
  bestScore: 0,
});
export const winRate = (s: BuilderStats) =>
  s.wins + s.losses + s.draws
    ? Math.round((100 * s.wins) / (s.wins + s.losses + s.draws))
    : 0;

/** Soma uma partida terminada às estatísticas (do ponto de vista do jogador `me`). */
export function addToStats(
  stats: BuilderStats | undefined,
  state: BuilderState,
  me: number,
): BuilderStats {
  const s = { ...emptyBuilderStats(), ...stats };
  const solo = state.config.players === 1;
  s.played++;
  if (!solo) {
    if (state.winner === -1) s.draws++;
    else if (state.winner === me) s.wins++;
    else s.losses++;
  }
  const mine = state.stats[me];
  s.words += mine.words;
  if (mine.longestWord.length > s.longestWord.length)
    s.longestWord = mine.longestWord;
  s.bestMove = Math.max(s.bestMove, mine.bestMove);
  s.bestScore = Math.max(s.bestScore, state.scores[me]);
  return s;
}

/** Junta as estatísticas do aparelho e da nuvem (fica o maior de cada uma). */
export function mergeStats(
  a: BuilderStats | undefined,
  b: BuilderStats | undefined,
): BuilderStats | undefined {
  if (!a) return b;
  if (!b) return a;
  return {
    played: Math.max(a.played, b.played),
    wins: Math.max(a.wins, b.wins),
    losses: Math.max(a.losses, b.losses),
    draws: Math.max(a.draws, b.draws),
    words: Math.max(a.words, b.words),
    longestWord:
      a.longestWord.length >= b.longestWord.length
        ? a.longestWord
        : b.longestWord,
    bestMove: Math.max(a.bestMove, b.bestMove),
    bestScore: Math.max(a.bestScore, b.bestScore),
  };
}

/** Partidas offline guardadas no máximo (as mais antigas terminadas saem primeiro). */
export const LOCAL_GAMES_MAX = 6;
export function keepGames(
  games: Record<string, LocalBuilderGame>,
): Record<string, LocalBuilderGame> {
  const entries = Object.entries(games);
  if (entries.length <= LOCAL_GAMES_MAX) return games;
  const sorted = entries.sort(
    (a, b) =>
      Number(a[1].state.status === "playing") -
        Number(b[1].state.status === "playing") ||
      a[1].createdAt - b[1].createdAt,
  );
  return Object.fromEntries(sorted.slice(entries.length - LOCAL_GAMES_MAX));
}
