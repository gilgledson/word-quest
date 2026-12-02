/**
 * Teste de tolerância a anúncio (intersticial do AdMob): depois do 3º duelo terminado no dia, um
 * vídeo de tela cheia, no máximo uma vez por dia, ao sair da tela de resultado. Metade dos jogadores
 * (grupo "video") vê o vídeo e a outra metade (grupo "controle") não, para comparar se quem vê
 * continua jogando e volta nos dias seguintes. O grupo é sorteado uma vez e fica guardado.
 *
 * Regra pura: o dia é a data do jogo (`today()`, AAAA-MM-DD), a mesma da recompensa diária.
 */

export const AD_BREAK = {
  /** Duelos terminados no dia antes do vídeo. */
  afterDuels: 3,
  /** Vídeos por dia. */
  maxPerDay: 1,
} as const;

/** Grupo do teste: vê o vídeo ou não (comparação). */
export type AdTestGroup = "video" | "controle";

export interface AdBreakState {
  /** Grupo sorteado na primeira vez (não muda depois). */
  group: AdTestGroup;
  /** Dia (AAAA-MM-DD) da contagem abaixo. */
  date: string;
  /** Duelos terminados nesse dia. */
  duels: number;
  /** Vídeos mostrados nesse dia. */
  shown: number;
}

/** Sorteia o grupo do teste (metade para cada lado). */
export const drawGroup = (rand: () => number = Math.random): AdTestGroup =>
  rand() < 0.5 ? "video" : "controle";

/** Estado de hoje: outro dia volta a contagem a zero; sem estado, sorteia o grupo. */
function forToday(
  s: AdBreakState | undefined,
  today: string,
  rand?: () => number,
): AdBreakState {
  const group = s?.group ?? drawGroup(rand);
  return s?.date === today
    ? { ...s, group }
    : { group, date: today, duels: 0, shown: 0 };
}

/** Conta um duelo terminado hoje. */
export function countDuel(
  s: AdBreakState | undefined,
  today: string,
  rand?: () => number,
): AdBreakState {
  const t = forToday(s, today, rand);
  return { ...t, duels: t.duels + 1 };
}

/** É hora do vídeo: grupo "video", já fez os duelos do dia e ainda não viu o vídeo de hoje. */
export const adBreakDue = (s: AdBreakState | undefined, today: string) =>
  !!s &&
  s.group === "video" &&
  s.date === today &&
  s.duels >= AD_BREAK.afterDuels &&
  s.shown < AD_BREAK.maxPerDay;

/** Anota o vídeo mostrado hoje (mesmo se a pessoa fechar rápido: o limite é de exibição). */
export function markShown(s: AdBreakState, today: string): AdBreakState {
  const t = forToday(s, today);
  return { ...t, shown: t.shown + 1 };
}
