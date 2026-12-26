/**
 * Pesquisas do PostHog em "API mode" (interface do próprio WordQuest) — PREPARADAS, DESLIGADAS
 * (docs/posthog/pesquisas.md). Nenhuma tela mostra pesquisa ainda.
 *
 * Regras de exibição (`surveyAllowed`): nunca durante o tutorial nem na primeira partida, só em
 * pausa natural ou depois de uma saída voluntária, no máximo uma a cada 14 dias, amostra pequena,
 * opcional e fechável. As respostas são opções fixas (sem texto livre, sem dado pessoal).
 */
export const SURVEY_GAP_DAYS = 14;
const LAST_KEY = "wq-survey-last";

export interface SurveyMoment {
  enabled: boolean;
  inTutorial: boolean;
  firstMatchDone: boolean;
  /** Saída voluntária de partida, fim de partida ou volta à tela inicial. */
  naturalPause: boolean;
  /** Número de 0 a 1 sorteado para a amostra. */
  roll: number;
  sample: number;
  now?: number;
}

export function surveyAllowed(m: SurveyMoment): boolean {
  if (!m.enabled || m.inTutorial || !m.firstMatchDone || !m.naturalPause)
    return false;
  if (m.roll >= m.sample) return false;
  const now = m.now ?? Date.now();
  let last = 0;
  try {
    last = Number(localStorage.getItem(LAST_KEY) ?? 0);
  } catch {
    return false;
  }
  return now - last >= SURVEY_GAP_DAYS * 86_400_000;
}

export function markSurveyShown(now = Date.now()) {
  try {
    localStorage.setItem(LAST_KEY, String(now));
  } catch {
    /* sem armazenamento: não mostra de novo nesta sessão de qualquer jeito */
  }
}

/** Pesquisa 2 da especificação: motivo de sair da partida (respostas fixas, em cada idioma). */
export const EXIT_SURVEY = {
  key: "match-exit-reason",
  question: {
    pt: "O que fez você querer sair da partida?",
    es: "¿Qué te hizo querer salir de la partida?",
    en: "What made you want to leave the match?",
    fr: "Qu'est-ce qui t'a donné envie de quitter la partie\u00a0?",
  },
  choices: [
    {
      id: "didnt_understand",
      pt: "Não entendi como jogar.",
      es: "No entendí cómo jugar.",
      en: "I didn't understand how to play.",
      fr: "Je n'ai pas compris comment jouer.",
    },
    {
      id: "too_hard",
      pt: "O jogo estava muito difícil.",
      es: "El juego era muy difícil.",
      en: "The game was too hard.",
      fr: "Le jeu était trop difficile.",
    },
    {
      id: "board_small",
      pt: "O tabuleiro estava pequeno.",
      es: "El tablero era pequeño.",
      en: "The board was too small.",
      fr: "Le plateau était trop petit.",
    },
    {
      id: "technical",
      pt: "Encontrei um problema técnico.",
      es: "Encontré un problema técnico.",
      en: "I ran into a technical problem.",
      fr: "J'ai eu un problème technique.",
    },
    {
      id: "style",
      pt: "Não gostei do estilo do jogo.",
      es: "No me gustó el estilo del juego.",
      en: "I didn't like the game's style.",
      fr: "Je n'ai pas aimé le style du jeu.",
    },
    {
      id: "other",
      pt: "Outro motivo.",
      es: "Otro motivo.",
      en: "Something else.",
      fr: "Autre raison.",
    },
  ],
} as const;

/**
 * Eventos que o PostHog espera de uma pesquisa com interface própria (documentação oficial,
 * "implementing custom surveys"): `survey shown`, `survey dismissed` e `survey sent`.
 */
export function surveyEvents(surveyId: string, iteration: number | undefined) {
  const base = {
    $survey_id: surveyId,
    ...(iteration !== undefined ? { $survey_iteration: iteration } : {}),
  };
  return {
    shown: ["survey shown", base] as const,
    dismissed: ["survey dismissed", base] as const,
    sent: (submissionId: string, questionId: string, choice: string) =>
      [
        "survey sent",
        {
          ...base,
          $survey_submission_id: submissionId,
          $survey_completed: true,
          [`$survey_response_${questionId}`]: choice,
        },
      ] as const,
  };
}
