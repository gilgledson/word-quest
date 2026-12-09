/**
 * WordQuest Adaptive Assist: Índice de Domínio do Jogador (IDJ), de 0 a 100. Métrica interna, nunca
 * mostrada ao jogador. Puro: sem React, armazenamento nem rede (funciona offline).
 *
 * O índice olha as últimas palavras jogadas (amostras) e separa duas coisas:
 * - domínio mecânico: sabe pôr letras e confirmar (falhas de INTERAÇÃO, nunca erro de resposta);
 * - autonomia: resolve palavras sem ajuda direta.
 * Daí sai o modo de assistência recomendado, com histerese: entra em espera ("standby") só com
 * evidência suficiente e sai só com dificuldade recorrente (uma charada difícil não basta).
 *
 * Pesos e limites são hipóteses de balanceamento, não valores comprovados.
 */

export const MASTERY_VERSION = 1;

export const MASTERY_WEIGHTS = {
  autonomy: 0.35,
  accuracy: 0.25,
  mechanicalMastery: 0.2,
  fluency: 0.1,
  consistency: 0.1,
} as const;

export const MASTERY_THRESHOLDS = {
  minimumEvaluatedWords: 12,
  minimumEvaluatedMatches: 3,
  masteryScore: 85,
  mechanicalMastery: 90,
  autonomy: 80,
  reactivationScore: 65,
  historySize: 30,
  /** Partidas lembradas (consistência e evidência mecânica). */
  matchHistory: 10,
  /** Antes disso, nenhuma redução da assistência (modo da fase). */
  minimumAutonomySamples: 5,
  minimumMatchesToReduce: 2,
  /** Folga para reduzir a assistência (histerese). */
  reduceMargin: 5,
  /** Dificuldade recorrente: N das últimas M amostras avaliadas. */
  recurringOf: 5,
  recurringMin: 3,
} as const;

/** Domínio mecânico comprovado: evidência independente e poucas falhas de interação. */
export const MECHANICS_PROOF = {
  placements: 6,
  confirmations: 3,
  matches: 2,
  maxFailureRate: 0.15,
  /** Falhas de interação que trazem a mão de volta (com evidência mínima). */
  regressFailureRate: 0.3,
  regressMinAttempts: 10,
} as const;

/** Competência ainda sem evidência entra com este valor provisório (nunca infla o índice). */
export const UNKNOWN_COMPETENCY = 40;
/** Episódio parado: tempo ativo sem progresso (vale mesmo sem assistência na tela). */
export const IDLE_EPISODE_MS = 15_000;

export type MasteryControlMode = "disabled" | "observe" | "active";
export const MASTERY_CONTROL_DEFAULT: MasteryControlMode = "observe";

export type AssistanceMode =
  "full" | "moderate" | "light" | "minimal" | "standby";
const MODE_ORDER: AssistanceMode[] = [
  "full",
  "moderate",
  "light",
  "minimal",
  "standby",
];
/** Maior etapa de assistência (1–4 da v3) que cada modo permite. */
export const MODE_CAP: Record<AssistanceMode, number> = {
  full: 4,
  moderate: 3,
  light: 2,
  minimal: 1,
  standby: 0,
};
/** Limite inferior de IDJ de cada modo. */
const MODE_FLOOR: Record<AssistanceMode, number> = {
  full: 0,
  moderate: 25,
  light: 50,
  minimal: 70,
  standby: 85,
};
export const bandFor = (score: number): AssistanceMode =>
  score >= 85
    ? "standby"
    : score >= 70
      ? "minimal"
      : score >= 50
        ? "light"
        : score >= 25
          ? "moderate"
          : "full";

/**
 * Desfecho da palavra:
 * - completed: o motor aceitou a palavra do jogador;
 * - rival_closed: o rival fechou antes (neutro: não é falta de autonomia);
 * - match_ended: a partida acabou com ela em andamento, sem sinal de dificuldade (neutro);
 * - abandoned: saiu ou deixou a palavra sem sinal de dificuldade (neutro);
 * - difficulty: não concluiu e mostrou dificuldade (erros, parado, confirmação inválida, Dica).
 */
export type WordOutcome =
  "completed" | "rival_closed" | "match_ended" | "abandoned" | "difficulty";

export interface WordMasterySample {
  /** `${partida}:${palavra}`: a mesma palavra numa partida é uma amostra só. */
  id: string;
  matchId: string;
  wordId: string;
  outcome: WordOutcome;
  correctPlacements: number;
  incorrectPlacements: number;
  invalidConfirmations: number;
  hintUsed: boolean;
  hintFree: boolean;
  /** A etapa 5 (Dica grátis) apareceu com a palavra em jogo (não revela letra). */
  freeHintOffered: boolean;
  /** Maior etapa MOSTRADA para esta palavra (0–4; a 5 fica de fora). */
  highestAssistanceShown: number;
  /** Maior etapa que o jogador SEGUIU (`assist_followed`), 0 se nenhuma. */
  followedStep: number;
  idleEpisodes: number;
  /** Assistência ligada e permitida no modo (sem ela, a amostra não prova autonomia "sem ajuda"). */
  assistEligible: boolean;
  activeDurationMs: number;
  timestamp: number;
}

export interface MechanicsEvidence {
  /** Letras postas com sucesso pelo jogador (certas ou não: erro de resposta não é falha mecânica). */
  placements: number;
  /** Confirmações processadas pelo motor (certas ou não). */
  confirmations: number;
  /** Falhas de interação: letra sem pista, soltar fora da grade, tocar o banco na vez do rival. */
  failures: number;
  /** Partidas com evidência mecânica (ids, as mais recentes). */
  matches: string[];
}

export interface MasteryChange {
  from: AssistanceMode | null;
  to: AssistanceMode;
  reason: MasteryReason;
  at: number;
  score: number;
}
export type MasteryReason =
  | "insufficient_evidence"
  | "mastery_reached"
  | "score_rose"
  | "score_dropped"
  | "recurring_difficulty"
  | "stable";

export interface MasteryState {
  version: number;
  samples: WordMasterySample[];
  matches: string[];
  mechanics: MechanicsEvidence;
  /** Modo recomendado pelo índice (calculado sempre, também em observação). */
  recommended: AssistanceMode;
  /** A mão tutorial já não é necessária (domínio mecânico comprovado). */
  handRetired: boolean;
  lastChange?: MasteryChange;
  /** Partida em que a assistência foi reduzida por último (no máximo um nível por partida). */
  reducedIn?: string;
}

export const emptyMastery = (): MasteryState => ({
  version: MASTERY_VERSION,
  samples: [],
  matches: [],
  mechanics: { placements: 0, confirmations: 0, failures: 0, matches: [] },
  recommended: "full",
  handRetired: false,
});

/** Estado gravado de outra versão (ou corrompido) recomeça do zero, sem quebrar. */
export const loadMastery = (s: MasteryState | undefined): MasteryState =>
  s && s.version === MASTERY_VERSION && Array.isArray(s.samples)
    ? s
    : emptyMastery();

const NEUTRAL: WordOutcome[] = ["rival_closed", "match_ended", "abandoned"];

/** Sinais de dificuldade da amostra (não dependem de assistência na tela). */
export const struggled = (s: WordMasterySample) =>
  s.outcome === "difficulty" ||
  s.hintUsed ||
  s.followedStep >= 2 ||
  s.incorrectPlacements >= 2 ||
  s.invalidConfirmations >= 1 ||
  s.idleEpisodes >= 2;

/**
 * Autonomia de uma amostra (0–1), ou `null` quando o desfecho é neutro. Mostrar assistência quase
 * não pesa; segui-la pesa conforme a etapa; usar a Dica pesa mais. A pista (etapa 1) pesa menos
 * que revelar uma letra.
 */
export function autonomyOf(s: WordMasterySample): number | null {
  if (NEUTRAL.includes(s.outcome)) return null;
  if (s.outcome === "difficulty") return 0;
  if (s.hintUsed) return 0.25;
  if (s.followedStep >= 4) return 0.45;
  if (s.followedStep === 3) return 0.55;
  if (s.followedStep === 2) return 0.7;
  if (s.highestAssistanceShown >= 2) return 0.9;
  if (s.highestAssistanceShown === 1) return 0.95;
  return 1;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function mechanicsFailureRate(m: MechanicsEvidence) {
  const attempts = m.placements + m.confirmations + m.failures;
  return attempts ? m.failures / attempts : 0;
}
export function mechanicsProven(m: MechanicsEvidence) {
  return (
    m.placements >= MECHANICS_PROOF.placements &&
    m.confirmations >= MECHANICS_PROOF.confirmations &&
    m.matches.length >= MECHANICS_PROOF.matches &&
    mechanicsFailureRate(m) <= MECHANICS_PROOF.maxFailureRate
  );
}

export type Competencies = {
  autonomy: number | null;
  accuracy: number | null;
  mechanicalMastery: number | null;
  fluency: number | null;
  consistency: number | null;
};

export function competencies(st: MasteryState): Competencies {
  const samples = st.samples;
  const auto = samples.map(autonomyOf).filter((x): x is number => x !== null);
  const autonomy =
    auto.length >= MASTERY_THRESHOLDS.minimumAutonomySamples
      ? Math.round(mean(auto) * 100)
      : null;

  let right = 0;
  let wrong = 0;
  let invalid = 0;
  for (const s of samples) {
    right += s.correctPlacements;
    wrong += s.incorrectPlacements;
    invalid += s.invalidConfirmations;
  }
  const accuracy =
    right + wrong >= 8
      ? Math.round(((right + 1) / (right + wrong + invalid * 0.5 + 2)) * 100)
      : null;

  // Domínio mecânico: só as interações essenciais (pôr letra e confirmar), pela taxa de falha de
  // interação. Remover, trocar de pista ou esperar a vez não são exigidos.
  const m = st.mechanics;
  const mechanicalMastery =
    m.placements >= 3 && m.confirmations >= 1
      ? Math.round(
          ((Math.min(1, m.placements / MECHANICS_PROOF.placements) +
            Math.min(1, m.confirmations / MECHANICS_PROOF.confirmations)) /
            2) *
            (1 - mechanicsFailureRate(m)) *
            100,
        )
      : null;

  // Fluidez: episódios parados pesam 80%, a duração só 20% (pensar devagar não é dificuldade).
  const fluency =
    samples.length >= MASTERY_THRESHOLDS.minimumAutonomySamples
      ? Math.round(
          mean(
            samples.map((s) => {
              const stuck = Math.min(1, s.idleEpisodes / 2);
              const slow = Math.min(
                1,
                Math.max(0, (s.activeDurationMs - 60_000) / 120_000),
              );
              return 1 - (0.8 * stuck + 0.2 * slow);
            }),
          ) * 100,
        )
      : null;

  // Consistência: partidas em que pelo menos metade das palavras avaliadas saiu sozinha (sem
  // exigir vitória).
  const byMatch = new Map<string, number[]>();
  for (const s of samples) {
    const a = autonomyOf(s);
    if (a === null) continue;
    byMatch.set(s.matchId, [...(byMatch.get(s.matchId) ?? []), a]);
  }
  const perMatch = [...byMatch.values()];
  const consistency =
    perMatch.length >= MASTERY_THRESHOLDS.minimumEvaluatedMatches
      ? Math.round(
          (perMatch.filter(
            (xs) => xs.filter((x) => x >= 0.8).length * 2 >= xs.length,
          ).length /
            perMatch.length) *
            100,
        )
      : null;

  return { autonomy, accuracy, mechanicalMastery, fluency, consistency };
}

export function masteryScore(c: Competencies) {
  const v = (x: number | null) => x ?? UNKNOWN_COMPETENCY;
  const score = Math.round(
    v(c.autonomy) * MASTERY_WEIGHTS.autonomy +
      v(c.accuracy) * MASTERY_WEIGHTS.accuracy +
      v(c.mechanicalMastery) * MASTERY_WEIGHTS.mechanicalMastery +
      v(c.fluency) * MASTERY_WEIGHTS.fluency +
      v(c.consistency) * MASTERY_WEIGHTS.consistency,
  );
  const known = Object.values(c).every((x) => x !== null);
  return { score, known };
}

/** Pelo menos N das últimas M amostras avaliadas (não neutras) com dificuldade. */
export function recurringDifficulty(samples: WordMasterySample[]) {
  const evaluated = samples
    .filter((s) => !NEUTRAL.includes(s.outcome))
    .slice(-MASTERY_THRESHOLDS.recurringOf);
  return evaluated.filter(struggled).length >= MASTERY_THRESHOLDS.recurringMin;
}

export type MasteryDiagnosis = {
  version: number;
  score: number;
  known: boolean;
  competencies: Competencies;
  samples: number;
  eligibleSamples: number;
  matches: number;
  mechanicsProven: boolean;
  handRetired: boolean;
  recurringDifficulty: boolean;
  recommended: AssistanceMode;
  lastChange?: MasteryChange;
};

export function diagnose(st: MasteryState): MasteryDiagnosis {
  const c = competencies(st);
  const { score, known } = masteryScore(c);
  return {
    version: st.version,
    score,
    known,
    competencies: c,
    samples: st.samples.length,
    eligibleSamples: st.samples.filter(
      (s) => s.assistEligible && autonomyOf(s) !== null,
    ).length,
    matches: st.matches.length,
    mechanicsProven: mechanicsProven(st.mechanics),
    handRetired: st.handRetired,
    recurringDifficulty: recurringDifficulty(st.samples),
    recommended: st.recommended,
    lastChange: st.lastChange,
  };
}

const rank = (m: AssistanceMode) => MODE_ORDER.indexOf(m);

/**
 * Próximo modo recomendado (histerese):
 * - sem evidência mínima, o modo da fase ("full"): nada é reduzido por falta de dados;
 * - "standby" só com todos os mínimos; sai dele para "minimal" (nunca direto para "full") quando o
 *   IDJ cai abaixo de 65 ou há dificuldade recorrente;
 * - reduzir pede o IDJ acima do limite da faixa com folga, no máximo um nível por partida;
 * - aumentar pede dificuldade recorrente, um nível por vez (uma charada difícil não basta).
 */
export function nextMasteryMode(
  prev: AssistanceMode,
  d: Omit<MasteryDiagnosis, "recommended" | "lastChange">,
  canReduce = true,
  /** A evidência nova trouxe dificuldade (a mesma janela antiga não aumenta a ajuda de novo). */
  freshStruggle = true,
): { mode: AssistanceMode; reason: MasteryReason } {
  const T = MASTERY_THRESHOLDS;
  // Sem evidência mínima, nada muda: ausência de dados nunca prova domínio.
  if (d.competencies.autonomy === null || d.matches < T.minimumMatchesToReduce)
    return { mode: prev, reason: "insufficient_evidence" };
  const canStandby =
    d.known &&
    d.score >= T.masteryScore &&
    (d.competencies.mechanicalMastery ?? 0) >= T.mechanicalMastery &&
    (d.competencies.autonomy ?? 0) >= T.autonomy &&
    d.eligibleSamples >= T.minimumEvaluatedWords &&
    d.matches >= T.minimumEvaluatedMatches;
  if (prev === "standby") {
    if (d.score < T.reactivationScore)
      return { mode: "minimal", reason: "score_dropped" };
    if (d.recurringDifficulty && freshStruggle)
      return { mode: "minimal", reason: "recurring_difficulty" };
    return { mode: "standby", reason: "stable" };
  }
  if (d.recurringDifficulty && freshStruggle && rank(prev) > 0)
    return {
      mode: MODE_ORDER[rank(prev) - 1],
      reason: "recurring_difficulty",
    };
  // Reduzir: um nível por partida, com folga, sem dificuldade recorrente na janela; "standby" só a
  // partir de "minimal" e com todos os mínimos.
  const next = MODE_ORDER[rank(prev) + 1];
  if (!canReduce || !next || d.recurringDifficulty)
    return { mode: prev, reason: "stable" };
  if (next === "standby")
    return canStandby
      ? { mode: "standby", reason: "mastery_reached" }
      : { mode: prev, reason: "stable" };
  if (d.score >= MODE_FLOOR[next] + T.reduceMargin)
    return { mode: next, reason: "score_rose" };
  return { mode: prev, reason: "stable" };
}

/** Evidência de uma partida (ou de uma palavra fechada) para juntar ao estado. */
export type MasteryEvidence = {
  matchId: string;
  samples: WordMasterySample[];
  mechanics?: Partial<Omit<MechanicsEvidence, "matches">>;
};

/**
 * Junta evidência nova, mantém os históricos limitados (30 palavras, 10 partidas), recalcula o
 * índice e o modo. A avaliação só acontece aqui (ao fechar uma palavra ou a partida), nunca no
 * meio de um gesto. Uma amostra com `id` repetido substitui a anterior (não conta duas vezes).
 */
export function commitEvidence(
  prev: MasteryState | undefined,
  ev: MasteryEvidence,
  now = Date.now(),
): { state: MasteryState; change?: MasteryChange } {
  const base = loadMastery(prev);
  const T = MASTERY_THRESHOLDS;
  const ids = new Set(ev.samples.map((s) => s.id));
  const samples = [
    ...base.samples.filter((s) => !ids.has(s.id)),
    ...ev.samples,
  ].slice(-T.historySize);
  const withMatch = (list: string[]) =>
    [...list.filter((m) => m !== ev.matchId), ev.matchId].slice(
      -T.matchHistory,
    );
  const m = ev.mechanics ?? {};
  const hasMech = !!(m.placements || m.confirmations || m.failures);
  let mechanics: MechanicsEvidence = {
    placements: base.mechanics.placements + (m.placements ?? 0),
    confirmations: base.mechanics.confirmations + (m.confirmations ?? 0),
    failures: base.mechanics.failures + (m.failures ?? 0),
    matches: hasMech
      ? withMatch(base.mechanics.matches)
      : base.mechanics.matches,
  };
  // Janela móvel: contadores grandes caem pela metade (o começo não pesa para sempre).
  if (mechanics.placements + mechanics.confirmations + mechanics.failures > 80)
    mechanics = {
      ...mechanics,
      placements: Math.ceil(mechanics.placements / 2),
      confirmations: Math.ceil(mechanics.confirmations / 2),
      failures: Math.floor(mechanics.failures / 2),
    };
  const matches = ev.samples.length ? withMatch(base.matches) : base.matches;
  const draft: MasteryState = { ...base, samples, matches, mechanics };
  // A mão sai com o domínio mecânico comprovado (mesmo antes do "standby") e só volta com falhas de
  // INTERAÇÃO recorrentes, nunca por erro de resposta.
  const attempts =
    mechanics.placements + mechanics.confirmations + mechanics.failures;
  const handRetired = base.handRetired
    ? !(
        attempts >= MECHANICS_PROOF.regressMinAttempts &&
        mechanicsFailureRate(mechanics) > MECHANICS_PROOF.regressFailureRate
      )
    : mechanicsProven(mechanics);
  const d = diagnose({ ...draft, handRetired });
  const { mode, reason } = nextMasteryMode(
    base.recommended,
    d,
    base.reducedIn !== ev.matchId,
    ev.samples.some((s) => !NEUTRAL.includes(s.outcome) && struggled(s)),
  );
  const reduced = rank(mode) > rank(base.recommended);
  const state: MasteryState = {
    ...draft,
    handRetired,
    recommended: mode,
    ...(reduced ? { reducedIn: ev.matchId } : {}),
  };
  if (mode === base.recommended) return { state };
  const change: MasteryChange = {
    from: base.recommended,
    to: mode,
    reason,
    at: now,
    score: d.score,
  };
  return { state: { ...state, lastChange: change }, change };
}
