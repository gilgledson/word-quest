/**
 * Funil da primeira experiência (medição): marcos que vão para o Analytics uma vez só por jogador,
 * na primeira vez que acontecem — a primeira jogada, a primeira palavra fechada, a primeira vez que
 * o rival joga e como termina (ou é abandonado) o primeiro duelo. Assim dá para ver onde quem
 * instalou o jogo para antes de chegar ao fim do primeiro duelo.
 */
export type Milestone =
  | "tutorial_clue_viewed"
  | "first_move"
  | "first_word"
  | "first_rival_turn"
  | "first_duel_end"
  | "first_duel_quit"
  | "first_free_word_started"
  | "first_free_word_completed"
  | "second_duel_started"
  | "second_day_duel"
  | "d1_open";

/**
 * Versão da primeira experiência (tutorial + 1ª palavra livre + ajuda). Vai em todos os eventos do
 * funil (`ONBOARDING_EVENTS`, posto em `track`), para comparar quem jogou cada versão. A v2
 * (8/12/2026) tem 2 balões, 1ª palavra de 3–4 letras, dicas de boas-vindas e ajuda progressiva;
 * a v3 troca a ajuda por assistência automática em toda a Aventura (uma letra por vez, intensidade
 * por fase); eventos sem o campo são da v1.
 */
export const ONBOARDING_VERSION = "v3";
export const ONBOARDING_EVENTS = new Set([
  "tutorial_clue_viewed",
  "tutorial_letter",
  "tutorial_word_done",
  "tutorial_complete",
  "tutorial_skipped",
  "first_move",
  "first_word",
  "first_rival_turn",
  "first_duel_end",
  "first_duel_quit",
  "first_free_word_started",
  "first_free_word_completed",
  "first_free_word_abandoned",
  "second_duel_started",
  "second_day_duel",
  "d1_open",
  "stuck_nudge_shown",
  "assist_followed",
  "hint_used",
  "duel_start",
]);

type WithMilestones = { milestones?: string[] };

/** O jogador já passou por este marco (e ele já foi medido). */
export const reached = (p: WithMilestones, m: Milestone) =>
  !!p.milestones?.includes(m);

/** O jogador com o marco anotado (sem repetir). */
export const withMilestone = <P extends WithMilestones>(
  p: P,
  m: Milestone,
): P =>
  reached(p, m) ? p : { ...p, milestones: [...(p.milestones ?? []), m] };

/**
 * Jogador que voltou: quantos dias depois do dia do primeiro duelo terminado (`firstDuelDay`, data
 * do jogo AAAA-MM-DD) cai `today`. Sem primeiro dia anotado, ou ainda no mesmo dia, não há volta
 * (`undefined`). É a base do marco `second_day_duel`: terminou um duelo em outro dia — o sinal de
 * jogador fiel que os anúncios podem usar como meta.
 */
export function daysSinceFirstDuel(
  p: { firstDuelDay?: string },
  today: string,
): number | undefined {
  if (!p.firstDuelDay) return undefined;
  const days = Math.round(
    (Date.parse(`${today}T12:00:00Z`) -
      Date.parse(`${p.firstDuelDay}T12:00:00Z`)) /
      86_400_000,
  );
  return days > 0 ? days : undefined;
}

/**
 * Jogador que voltou, a base do marco `second_day_duel`: quantos dias depois do primeiro dia de jogo
 * (`firstPlayDay`, dia da primeira jogada) cai `today`. Quem jogou antes desse campo existir usa o dia
 * do primeiro duelo terminado. O marco dispara na primeira jogada feita em outro dia (antes, só ao
 * terminar um duelo), para chegar perto do D1 e dar volume às campanhas que otimizam por ele.
 */
export const daysSinceFirstPlay = (
  p: { firstPlayDay?: string; firstDuelDay?: string },
  today: string,
) =>
  daysSinceFirstDuel({ firstDuelDay: p.firstPlayDay ?? p.firstDuelDay }, today);

/**
 * D1: o jogador abriu o app no dia seguinte ao da instalação (`firstOpenDay`), antes de jogar.
 * Devolve os parâmetros do evento `d1_open` quando ele deve ser medido agora, ou `null`.
 * Só vale para quem instalou depois do campo existir; quem restaurou o progresso de outro aparelho
 * (primeiro duelo antes do dia da instalação) não conta. Depois do dia 1, não mede mais.
 */
export function d1OpenParams(
  p: {
    firstOpenDay?: string;
    firstDuelDay?: string;
    milestones?: string[];
  },
  today: string,
): Record<string, string | number | boolean> | null {
  if (!p.firstOpenDay || reached(p, "d1_open")) return null;
  if (p.firstDuelDay && p.firstDuelDay < p.firstOpenDay) return null;
  const days = daysSinceFirstDuel({ firstDuelDay: p.firstOpenDay }, today);
  if (days !== 1) return null;
  return {
    played_first_day: reached(p, "first_move"),
    first_duel_done: reached(p, "first_duel_end"),
  };
}

/** Já passou do dia 1 sem medir o D1: não há mais o que medir (para de conferir). */
export const d1OpenExpired = (
  p: { firstOpenDay?: string; milestones?: string[] },
  today: string,
) =>
  !!p.firstOpenDay &&
  !reached(p, "d1_open") &&
  (daysSinceFirstDuel({ firstDuelDay: p.firstOpenDay }, today) ?? 0) > 1;

/** Nome do modo da partida nos eventos. */
export const duelMode = (m: {
  online?: boolean;
  /** Procura de oponente em que ninguém chegou (o rival do jogo assumiu). */
  bot?: boolean;
  daily?: boolean;
  casual?: boolean;
  /** Partida da Torre das Palavras. */
  tower?: boolean;
}) =>
  m.online
    ? m.bot
      ? "online_bot"
      : "online"
    : m.daily
      ? "diario"
      : m.tower
        ? "torre"
        : m.casual
          ? "casual"
          : "aventura";
