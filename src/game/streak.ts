/**
 * Sequência de dias ("🔥 N dias seguidos"), como a do Duolingo: um dia conta quando o jogador termina
 * pelo menos uma partida (duelo de qualquer modo, fase da Aventura, Torre ou desafio do dia; o
 * tutorial não conta). Jogar de novo no mesmo dia não muda nada; pular um dia zera, a não ser que
 * haja um protetor, que cobre um dia perdido sozinho. Marcos (3, 7, 14, 30… dias) pagam moedas e
 * alguns dão um protetor.
 *
 * Regra pura: as datas são as do jogo (`today()`, AAAA-MM-DD, fuso de São Paulo).
 */

export interface StreakState {
  /** Último dia que contou. */
  last: string;
  /** Dias seguidos até `last`. */
  count: number;
  /** Maior sequência já feita. */
  best: number;
  /** Protetores guardados (cada um cobre um dia sem jogar). */
  freezes?: number;
  /** Maior sequência já comemorada na tela (a comemoração aparece uma vez por dia novo). */
  seen?: number;
  /** Dia em que um protetor cobriu o dia perdido (a comemoração avisa). */
  saved?: string;
}

/** Marcos: dias seguidos → moedas e protetores de prêmio. */
export const STREAK_MILESTONES: readonly {
  days: number;
  coins: number;
  freezes?: number;
}[] = [
  { days: 3, coins: 50 },
  { days: 7, coins: 150, freezes: 1 },
  { days: 14, coins: 300 },
  { days: 30, coins: 600, freezes: 1 },
  { days: 50, coins: 800 },
  { days: 100, coins: 1500, freezes: 1 },
];

/** Depois do último marco da lista: a cada 50 dias, 1.000 moedas. */
const LATE_EVERY = 50;
const LATE_COINS = 1000;

/** Protetores guardados no máximo. */
export const MAX_FREEZES = 2;

const shift = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** O marco que cai exatamente em `days` (ou nada). */
export function milestoneAt(days: number) {
  const listed = STREAK_MILESTONES.find((m) => m.days === days);
  if (listed) return listed;
  const lastListed = STREAK_MILESTONES[STREAK_MILESTONES.length - 1].days;
  if (days > lastListed && (days - lastListed) % LATE_EVERY === 0)
    return { days, coins: LATE_COINS };
  return undefined;
}

/** Próximo marco depois de `days`. */
export function nextMilestone(days: number) {
  for (let d = days + 1; ; d++) {
    const m = milestoneAt(d);
    if (m) return m;
  }
}

/** Situação da sequência hoje: quantos dias valem, se hoje já contou e se está em risco. */
export function streakOf(s: StreakState | undefined, today: string) {
  if (!s) return { count: 0, doneToday: false, alive: false, freezes: 0 };
  const freezes = s.freezes ?? 0;
  if (s.last === today)
    return { count: s.count, doneToday: true, alive: true, freezes };
  const yesterday = shift(today, -1);
  // Ontem contou, ou faltou só ontem e há protetor: a sequência segue viva até o fim de hoje.
  const alive =
    s.last === yesterday || (s.last === shift(today, -2) && freezes > 0);
  return { count: alive ? s.count : 0, doneToday: false, alive, freezes };
}

export type StreakEvent =
  | { kind: "same" }
  | {
      kind: "extended";
      count: number;
      /** Um protetor cobriu o dia perdido. */
      freezeUsed: boolean;
      /** Sequência que acabou (pulou dia sem protetor), se havia uma de 2+ dias. */
      lost?: number;
      milestone?: { days: number; coins: number; freezes?: number };
    };

/**
 * Conta uma partida terminada hoje. Devolve o novo estado e o que aconteceu (para a medição e a
 * comemoração); as moedas do marco já entram em `coins`.
 */
export function countPlay<P extends { coins: number; streak?: StreakState }>(
  p: P,
  today: string,
): { player: P; event: StreakEvent } {
  const s = p.streak;
  if (s?.last === today) return { player: p, event: { kind: "same" } };
  const view = streakOf(s, today);
  const freezeUsed = !!s && view.alive && s.last !== shift(today, -1);
  const count = view.alive && s ? s.count + 1 : 1;
  const lost = !view.alive && s && s.count >= 2 ? s.count : undefined;
  const milestone = milestoneAt(count);
  const freezes = Math.min(
    MAX_FREEZES,
    (s?.freezes ?? 0) - (freezeUsed ? 1 : 0) + (milestone?.freezes ?? 0),
  );
  const streak: StreakState = {
    last: today,
    count,
    best: Math.max(s?.best ?? 0, count),
    ...(freezes > 0 ? { freezes } : {}),
    ...(s?.seen !== undefined ? { seen: s.seen } : {}),
    ...(freezeUsed ? { saved: today } : {}),
  };
  return {
    player: {
      ...p,
      coins: p.coins + (milestone?.coins ?? 0),
      streak,
    },
    event: {
      kind: "extended",
      count,
      freezeUsed,
      ...(lost ? { lost } : {}),
      ...(milestone ? { milestone } : {}),
    },
  };
}

/** A comemoração do dia ainda não apareceu (hoje contou e a tela não mostrou esse número). */
export function celebrationDue(s: StreakState | undefined, today: string) {
  return !!s && s.last === today && (s.seen ?? 0) !== s.count;
}

/** Marca a comemoração de hoje como vista. */
export function markSeen<P extends { streak?: StreakState }>(p: P): P {
  return p.streak ? { ...p, streak: { ...p.streak, seen: p.streak.count } } : p;
}

/** Os últimos 7 dias (o mais antigo primeiro), marcando os que fazem parte da sequência atual. */
export function weekOf(s: StreakState | undefined, today: string) {
  const { count, doneToday } = streakOf(s, today);
  const end = doneToday ? today : shift(today, -1);
  const first = count > 0 ? shift(end, -(count - 1)) : undefined;
  return Array.from({ length: 7 }, (_, i) => {
    const date = shift(today, i - 6);
    const done =
      !!first && !!s && date >= first && date <= end && date <= s.last;
    return { date, done, today: date === today };
  });
}

/** Junta a sequência de dois aparelhos: vale a mais recente (no mesmo dia, a maior). */
export function mergeStreak(
  a: StreakState | undefined,
  b: StreakState | undefined,
): StreakState | undefined {
  if (!a || !b) return a ?? b;
  const pick =
    a.last > b.last || (a.last === b.last && a.count >= b.count) ? a : b;
  const freezes = Math.min(
    MAX_FREEZES,
    Math.max(a.freezes ?? 0, b.freezes ?? 0),
  );
  return {
    ...pick,
    best: Math.max(a.best, b.best, pick.count),
    ...(freezes > 0 ? { freezes } : {}),
  };
}
