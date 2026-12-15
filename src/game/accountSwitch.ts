/**
 * O aparelho passou para outra conta do mesmo jogador do Play Games (a de maior progresso; ver
 * services/firebaseUser). O progresso do jogo (fases, moedas, itens) é do aparelho e fica; o que era
 * da conta antiga no servidor sai do aparelho:
 * - a liga passa a ser a da conta nova (liga atual e o grupo/XP desta semana, sem reenviar nada);
 * - o resultado da semana passada não é pago de novo (a conta nova já o recebeu noutro aparelho);
 * - os duelos por turnos da conta antiga saem de "Minhas partidas" e as apostas deles voltam;
 * - o ranking do desafio diário da conta antiga sai (os resultados dela ficam com ela).
 */
import type { LinkedLeague } from "../services/firebaseUser";
import type { Player } from "../services/repository";
import { previousWeek, weekOf, type Tier } from "./league";

export function afterAccountSwitch(
  p: Player,
  to: { tier: Tier; league?: LinkedLeague },
  now = Date.now(),
): Player {
  const week = weekOf(now);
  const refund = Object.values(p.wagers ?? {}).reduce((a, b) => a + b, 0);
  const {
    league: _league,
    wagers: _wagers,
    onlineMatches: _matches,
    dailyRank: _dailyRank,
    ...rest
  } = p;
  const league = to.league?.week === week ? to.league : undefined;
  return {
    ...rest,
    coins: p.coins + refund,
    leagueTier: to.tier,
    leagueSeen: previousWeek(week),
    ...(league
      ? {
          league: {
            week,
            xp: league.xp,
            sent: league.xp,
            seat: { tier: league.tier, group: league.group },
          },
        }
      : {}),
  };
}
