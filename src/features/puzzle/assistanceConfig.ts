import {
  emptyMastery,
  MODE_CAP,
  type AssistanceMode,
  type MasteryControlMode,
  type MasteryState,
} from "../../game/mastery";

/**
 * Intensidade da assistência automática (a ajuda que aparece quando o jogador fica parado, como nos
 * jogos de combinar). As faixas e os tempos são hipóteses para medir (`stuck_nudge_shown`, um por
 * sugestão com a maior etapa e quantas apareceram; `assist_followed`), não valores comprovados.
 *
 * Etapas (sempre UMA letra correta por vez, e nunca colocada pela assistência):
 *   1 clue        brilho suave na pista que dá para resolver;
 *   2 letters     a peça do banco que serve nela pulsa de leve;
 *   3 letter_cell a peça e a casa dela brilham juntas;
 *   4 hand        a mão mostra o gesto de arrastar a peça até a casa;
 *   5 free_hint   a Dica pulsa com a frase de grátis (só quando ela é grátis; a paga nunca pulsa).
 */
export type AssistStep = 0 | 1 | 2 | 3 | 4 | 5;
export type AssistTimes = Record<1 | 2 | 3 | 4 | 5, number>;
export type AssistTier = "1-5" | "6-10" | "11-20" | "21-50" | "extra";
export type AssistMode = "campaign" | "casual" | "tower" | "daily" | "online";

export const ASSIST_STEP_NAMES = [
  "",
  "clue",
  "letters",
  "letter_cell",
  "hand",
  "free_hint",
] as const;

/**
 * Tempos parado até cada etapa. Mais longos desde 24/12/2026: no teste com jogadores
 * (PlaytestCloud) a ajuda que aparecia em 3–5 s parecia "empurrar" e tirar a vez de pensar; o dono
 * achou o mesmo. Antes: 5/10/15/20/30 s (fase 1: 3/5/7/8/12 s).
 */
export const ASSIST_MS: AssistTimes = {
  1: 10_000,
  2: 18_000,
  3: 26_000,
  4: 35_000,
  5: 45_000,
};
/** Fase 1 até vencê-la: as mesmas etapas mais cedo, até ele pegar o jeito de arrastar. */
export const ASSIST_MS_FIRST: AssistTimes = {
  1: 8_000,
  2: 14_000,
  3: 20_000,
  4: 25_000,
  5: 35_000,
};
/** A mão (etapa 4) só até esta fase da Aventura; depois a ajuda para no brilho da peça e da casa. */
export const ASSIST_HAND_UNTIL = 3;
/** Tempo parado na vez até o guia livre do 1º duelo (balão e mão) aparecer. */
export const FREE_GUIDE_IDLE_MS = 10_000;
/** Depois da Aventura (Casual, Torre, Temas): só o destaque, e bem mais tarde. */
export const ASSIST_MS_EXTRA: AssistTimes = { ...ASSIST_MS, 1: 20_000 };
/** Com o relógio da vez ligado, uma etapa só aparece se ainda sobrar este tempo. */
export const ASSIST_TURN_MARGIN_MS = 3_000;
/**
 * O Assistente de jogo só existe nas fases 1 a 10 da Aventura (25/12/2026, pedido do dono): depois
 * disso, e nos outros modos (Casual, Torre), o jogador joga sem sugestões automáticas.
 */
export const ASSIST_UNTIL = 10;
/** Esta partida tem Assistente de jogo (sugestões automáticas e o botão no cartão da pista)? */
export const assistantPhase = (mode: AssistMode, puzzleNumber: number) =>
  mode === "campaign" && puzzleNumber <= ASSIST_UNTIL;

/** Faixas da Aventura, da mais forte para a mais leve. */
const CAMPAIGN_TIERS: { tier: AssistTier; upTo: number; cap: AssistStep }[] = [
  { tier: "1-5", upTo: 5, cap: 4 },
  { tier: "6-10", upTo: 10, cap: 3 },
  { tier: "11-20", upTo: 20, cap: 2 },
  { tier: "21-50", upTo: Infinity, cap: 1 },
];
/** Faixas em que a etapa da Dica grátis também aparece. */
const FREE_OFFER: AssistTier[] = ["1-5", "6-10"];

export type AssistPrefs = { auto: boolean; motion: boolean };
/** Ajuste por desempenho, guardado no jogador (local). `shift` ≤ 0: quantas faixas mais leve. */
export type AssistProgress = { shift: number; quiet: number; struggle: number };
export const ASSIST_PROGRESS: AssistProgress = {
  shift: 0,
  quiet: 0,
  struggle: 0,
};

export type Assistance = {
  tier: AssistTier;
  /** Teto da fase (sem o ajuste de desempenho): a intensidade nunca passa dele. */
  phaseTier: AssistTier;
  /** Etapas que podem aparecer, em ordem. */
  steps: AssistStep[];
  times: AssistTimes;
};

/**
 * Faixa e etapas desta partida, ou `undefined` (assistência desligada: fora das fases 1–10 da
 * Aventura — online, Desafio do Dia, Casual, Torre, fase 11+ — ou o jogador desligou). O ajuste de desempenho deixa a faixa mais leve, nunca mais forte que a da fase
 * nem mais leve que a 21–50. Sem animações de ajuda, a mão (etapa 4) não aparece: a 3 fica parada.
 */
export function assistanceFor(o: {
  mode: AssistMode;
  puzzleNumber: number;
  /** Ainda não venceu esta fase (vale só para a fase 1). */
  firstTry: boolean;
  prefs: AssistPrefs;
  progress?: AssistProgress;
  /** A Dica desta partida ainda é grátis (boas-vindas ou Plus). */
  freeHint: boolean;
}): Assistance | undefined {
  if (!o.prefs.auto || !assistantPhase(o.mode, o.puzzleNumber))
    return undefined;
  const motion = (steps: AssistStep[]) =>
    o.prefs.motion ? steps : steps.filter((s) => s !== 4);
  const phase = Math.max(
    0,
    CAMPAIGN_TIERS.findIndex((t) => o.puzzleNumber <= t.upTo),
  );
  const shift = Math.min(0, o.progress?.shift ?? 0);
  const index = Math.min(CAMPAIGN_TIERS.length - 1, phase - shift);
  const { tier, cap } = CAMPAIGN_TIERS[index];
  const steps: AssistStep[] = [];
  for (let s = 1; s <= cap; s++)
    if (s !== 4 || o.puzzleNumber <= ASSIST_HAND_UNTIL)
      steps.push(s as AssistStep);
  if (o.freeHint && FREE_OFFER.includes(tier)) steps.push(5);
  return {
    tier,
    phaseTier: CAMPAIGN_TIERS[phase].tier,
    steps: motion(steps),
    times: o.puzzleNumber === 1 && o.firstTry ? ASSIST_MS_FIRST : ASSIST_MS,
  };
}

/** Maior etapa permitida até `limit` (0 se nenhuma). */
export const highestUpTo = (steps: AssistStep[], limit: number): AssistStep =>
  steps.reduce<AssistStep>((m, s) => (s <= limit && s > m ? s : m), 0);

/**
 * Ajuste por desempenho ao fim de uma partida da Aventura:
 * - 3 vitórias seguidas sem passar da etapa 1 → uma faixa mais leve;
 * - chegou ao teto da faixa em 2 partidas seguidas, ou errou 3 letras ou mais → uma faixa mais
 *   forte de volta (nunca acima da faixa da fase: `shift` não passa de 0).
 */
export function nextAssistProgress(
  p: AssistProgress,
  m: { won: boolean; maxStep: AssistStep; cap: AssistStep; wrong: number },
): AssistProgress {
  const hard = m.wrong >= 3;
  // Com teto 1 (só o destaque), chegar a ele é o normal: lá a dificuldade é medida pelos erros.
  const atCap = m.cap >= 2 && m.maxStep >= m.cap;
  if (hard || atCap) {
    const struggle = p.struggle + 1;
    if (hard || struggle >= 2)
      return { shift: Math.min(0, p.shift + 1), quiet: 0, struggle: 0 };
    return { ...p, quiet: 0, struggle };
  }
  if (m.won && m.maxStep <= 1) {
    const quiet = p.quiet + 1;
    if (quiet >= 3)
      return {
        shift: Math.max(-(CAMPAIGN_TIERS.length - 1), p.shift - 1),
        quiet: 0,
        struggle: 0,
      };
    return { ...p, quiet, struggle: 0 };
  }
  return { ...p, quiet: m.maxStep >= 2 ? 0 : p.quiet, struggle: 0 };
}

/**
 * Política explícita que combina a assistência da fase (v3) com o Índice de Domínio, nesta ordem:
 * 1. modo de jogo e 2. preferências do jogador (já resolvidos em `assistanceFor`: online, Desafio do
 *    Dia e "Sugestões automáticas" desligada dão `undefined`; sem "Animações de ajuda", sem mão);
 * 3. coach e partida (quem chama: `activeRef` da assistência);
 * 4. teto da fase (as etapas de `assistanceFor`);
 * 5. domínio: só no controle `active`, limita ao teto do modo recomendado; com o domínio mecânico
 *    comprovado a mão (etapa 4) sai;
 * 6. dificuldade da partida: em "standby", `contextual` libera só a pista (1) naquela palavra;
 * 7. relógio da vez e 8. sugestão válida: depois, em `useStuckHelp` e `useAssistSuggestion`.
 * Em `observe` e `disabled` devolve a assistência da v3 sem nenhuma mudança.
 */
export function resolveAssistance(o: {
  base: Assistance | undefined;
  control: MasteryControlMode;
  mastery: { recommended: AssistanceMode; handRetired: boolean } | undefined;
  contextual: boolean;
}): Assistance | undefined {
  const { base, control, mastery } = o;
  if (!base || control !== "active" || !mastery) return base;
  const standby = mastery.recommended === "standby";
  const cap = standby && o.contextual ? 1 : MODE_CAP[mastery.recommended];
  const steps = base.steps.filter((s) =>
    s === 5 ? !standby : s <= cap && !(s === 4 && mastery.handRetired),
  );
  return { ...base, steps };
}

/**
 * Jogador antigo: quantas fases vencidas antes da assistência chegar decidem por onde ela começa.
 * O ponto de partida é o próprio ajuste por desempenho (`shift` mais leve que a fase), então, se ele
 * travar, a ajuda volta sozinha para a faixa da fase. Sem a mão em nenhum dos dois.
 */
export const VETERAN_START = [
  { wins: 10, shift: -3, mode: "minimal" }, // só a pista
  { wins: 3, shift: -2, mode: "light" }, // no máximo uma peça
] as const satisfies readonly {
  wins: number;
  shift: number;
  mode: AssistanceMode;
}[];

type AssistStartPlayer = {
  stars?: Record<string, number>;
  milestones?: string[];
  assistStart?: { wins: number; veteran: boolean; at: number };
  assist?: AssistProgress;
  mastery?: MasteryState;
};

/**
 * Migração explícita, uma vez (na carga do jogador): grava como ele estava quando a assistência
 * chegou e, para quem já tinha vitórias, o ponto de partida mais leve (na v3 e no Índice de
 * Domínio). Jogador novo grava 0 e segue a curva normal das fases; depois de gravado, não muda.
 */
export function normalizeAssistStart<P extends AssistStartPlayer>(
  p: P,
  now = Date.now(),
): P & AssistStartPlayer {
  if (p.assistStart) return p;
  const wins = Object.values(p.stars ?? {}).filter((n) => n > 0).length;
  const veteran = wins > 0 || !!p.milestones?.includes("first_duel_end");
  const start = VETERAN_START.find((v) => wins >= v.wins);
  return {
    ...p,
    assistStart: { wins, veteran, at: now },
    ...(start && !p.assist
      ? { assist: { shift: start.shift, quiet: 0, struggle: 0 } }
      : {}),
    ...(start && !p.mastery
      ? {
          mastery: {
            ...emptyMastery(),
            recommended: start.mode,
            handRetired: true,
          },
        }
      : {}),
  };
}
