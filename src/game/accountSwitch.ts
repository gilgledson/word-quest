/**
 * O aparelho passou para outra conta do mesmo jogador do Play Games (a de maior progresso; ver
 * services/firebaseUser). O progresso do jogo (fases, moedas, itens) é do aparelho e fica; o que era
 * da conta antiga no servidor sai do aparelho:
 * - a liga passa a ser a da conta nova (liga atual e o grupo/XP desta semana, sem reenviar nada);
 * - o resultado da semana passada não é pago de novo (a conta nova já o recebeu noutro aparelho);
 * - os duelos por turnos da conta antiga saem de "Minhas partidas" e as apostas deles voltam;
 * - o ranking do desafio diário da conta antiga sai (os resultados dela ficam com ela);
 * - os bloqueados da conta antiga saem (os da conta nova chegam do servidor).
 */
import type { LinkedLeague } from "../services/firebaseUser";
import type { AccountLink, Player } from "../services/repository";
import { previousWeek, weekOf, type Tier } from "./league";
import { mergeProgress, type ProgressSave } from "./progressSync";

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
    blocked: _blocked,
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

/**
 * Ajustes e dados do APARELHO, que não mudam quando ele troca de conta (sons, acessibilidade,
 * lembretes, conta do Play Games do celular, Plus/Sem anúncios da loja do aparelho).
 */
export const DEVICE_KEYS = [
  "sound",
  "soundChosen",
  "music",
  "vibration",
  "animations",
  "highContrast",
  "turnTimer",
  "assistAuto",
  "assistMotion",
  "reminders",
  "premium",
  "plusNudge",
  "oldNative",
  "appOpens",
  "firstOpenDay",
  "playGames",
] as const satisfies readonly (keyof Player)[];

/**
 * Jogador que o aparelho passa a ter ao entrar noutra conta (Google/Apple já ligado a outro perfil,
 * escolhida com confirmação). NADA é juntado entre as duas contas:
 * - parte da cópia que ESTE aparelho guardou da conta de destino (se já esteve nela) ou de um jogador
 *   novo — moedas e itens são de cada aparelho na 1ª versão;
 * - o progresso não econômico vem da conta de destino (`progress`), pela junção de sempre;
 * - os ajustes do aparelho continuam os mesmos.
 * O jogador que sai já foi copiado (services/backups) antes de chamar isto.
 */
export function playerForAccount(
  current: Player,
  account: Pick<AccountLink, "uid" | "google" | "apple">,
  opts: {
    fresh: Player;
    backup?: Player;
    progress?: ProgressSave;
    now?: number;
  },
): Player {
  const start: Player = opts.backup
    ? { ...opts.backup }
    : { ...opts.fresh, tutorialDone: false, tourDone: false };
  for (const k of DEVICE_KEYS)
    (start as unknown as Record<string, unknown>)[k] = current[k];
  const linked: Player = {
    ...start,
    account: {
      uid: account.uid,
      ...(account.google ? { google: account.google } : {}),
      ...(account.apple ? { apple: account.apple } : {}),
      at: opts.now ?? Date.now(),
    },
  };
  return opts.progress ? mergeProgress(linked, opts.progress) : linked;
}
