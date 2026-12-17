/**
 * Vídeo de tela cheia (intersticial do AdMob) entre partidas: a cada 3 partidas terminadas (duelos
 * de qualquer modo e fases da aventura), ao sair da tela de resultado, sem limite prático por dia (teto de segurança 30) e com pelo menos
 * 3 minutos entre um e outro. Vale para todos os jogadores desde 4/12/2026; antes era um teste A/B
 * (1 vídeo por dia, só para o grupo "video"). De 6/12 a 10/12/2026 foi a cada 2 partidas (voltou a
 * 3 com a queda do D1). O campo `group` ficou guardado de quem já tinha sido sorteado, mas não
 * decide mais nada.
 *
 * Regra pura: o dia é a data do jogo (`today()`, AAAA-MM-DD), a mesma da recompensa diária.
 */

export const AD_BREAK = {
  /** Partidas terminadas entre um vídeo e o próximo. */
  afterDuels: 3,
  /** Teto de segurança por dia (não é limite de produto: quem joga muito vê mais vídeos). */
  maxPerDay: 30,
  /** Intervalo mínimo entre dois vídeos (ms). */
  minGapMs: 3 * 60_000,
} as const;

/** Grupo do antigo teste A/B (só leitura: não muda mais quem vê o vídeo). */
export type AdTestGroup = "video" | "controle";

export interface AdBreakState {
  /** Grupo do antigo teste A/B, de quem foi sorteado antes do fim do teste. */
  group?: AdTestGroup;
  /** Dia (AAAA-MM-DD) da contagem abaixo. */
  date: string;
  /** Partidas terminadas nesse dia. */
  duels: number;
  /** Vídeos mostrados nesse dia. */
  shown: number;
  /** Partidas terminadas desde o último vídeo (sem o campo: as do dia). */
  since?: number;
  /** Quando o último vídeo foi mostrado (ms). */
  lastAt?: number;
}

/** Estado de hoje: outro dia volta a contagem a zero (guarda a hora do último vídeo). */
function forToday(s: AdBreakState | undefined, today: string): AdBreakState {
  if (s?.date === today) return s;
  return {
    ...(s?.group ? { group: s.group } : {}),
    date: today,
    duels: 0,
    shown: 0,
    since: 0,
    ...(s?.lastAt ? { lastAt: s.lastAt } : {}),
  };
}

/** Partidas desde o último vídeo (estado antigo, sem `since`: as do dia). */
const sinceLast = (s: AdBreakState) => s.since ?? s.duels;

/** Conta uma partida terminada hoje. */
export function countDuel(
  s: AdBreakState | undefined,
  today: string,
): AdBreakState {
  const t = forToday(s, today);
  return { ...t, duels: t.duels + 1, since: sinceLast(t) + 1 };
}

/** É hora do vídeo: `afterDuels` partidas desde o último, abaixo do limite do dia e longe do anterior. */
export const adBreakDue = (
  s: AdBreakState | undefined,
  today: string,
  now: number = Date.now(),
) =>
  !!s &&
  s.date === today &&
  sinceLast(s) >= AD_BREAK.afterDuels &&
  s.shown < AD_BREAK.maxPerDay &&
  (!s.lastAt || now - s.lastAt >= AD_BREAK.minGapMs);

/** Falta uma partida para o próximo vídeo (ou já é a hora): vale carregar o vídeo antes. */
export const adBreakSoon = (s: AdBreakState | undefined, today: string) =>
  !!s &&
  s.date === today &&
  sinceLast(s) >= AD_BREAK.afterDuels - 1 &&
  s.shown < AD_BREAK.maxPerDay;

/** Anota o vídeo mostrado (mesmo se a pessoa fechar rápido: o limite é de exibição). */
export function markShown(
  s: AdBreakState,
  today: string,
  now: number = Date.now(),
): AdBreakState {
  const t = forToday(s, today);
  return { ...t, shown: t.shown + 1, since: 0, lastAt: now };
}
