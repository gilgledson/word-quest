import { reached } from "./funnel";

/**
 * Dicas de boas-vindas: o jogador novo tem a 1ª dica de até 5 partidas fáceis de graça (o Plus
 * continua com a 1ª dica de cada partida grátis, sem gastar estas).
 *
 * Guardamos quantas já foram USADAS (`starterHintsUsed`, de 0 a 5), um número que só sobe: o cloud
 * save junta com o maior valor, e trocar de aparelho ou restaurar um save antigo não devolve dicas.
 * Limitação conhecida: dois aparelhos sem conexão gastando ao mesmo tempo somam pelo maior, não pela
 * soma (até 2 dicas a mais no pior caso); não vale uma solução distribuída para isso.
 */
export const STARTER_HINTS = 5;

type StarterPlayer = {
  starterHintsUsed?: number;
  stars?: Record<string, number>;
  milestones?: string[];
};

/** Já jogou a Aventura: estrela em alguma fase ou o primeiro duelo concluído. */
export const veteran = (p: StarterPlayer) =>
  Object.values(p.stars ?? {}).some((n) => n > 0) ||
  reached(p, "first_duel_end");

/**
 * Migração explícita, uma vez: quem ainda não tem o campo ganha 0 usadas (novo, ou que nunca
 * terminou o 1º duelo) ou 5 usadas (quem já progrediu). Depois de gravado, não é recalculado.
 */
export function normalizeStarterHints<P extends StarterPlayer>(p: P): P {
  if (typeof p.starterHintsUsed === "number") return p;
  return { ...p, starterHintsUsed: veteran(p) ? STARTER_HINTS : 0 };
}

/** Dicas de boas-vindas que ainda restam (sem o campo, nenhuma: a normalização decide antes). */
export const starterHintsLeft = (p: StarterPlayer) =>
  typeof p.starterHintsUsed === "number"
    ? Math.max(0, STARTER_HINTS - p.starterHintsUsed)
    : 0;

/** O jogador com uma dica de boas-vindas a mais gasta (nunca passa de 5). */
export const spendStarterHint = <P extends StarterPlayer>(p: P): P => ({
  ...p,
  starterHintsUsed: Math.min(STARTER_HINTS, (p.starterHintsUsed ?? 0) + 1),
});
