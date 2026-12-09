import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  ASSIST_MS,
  highestUpTo,
  type AssistStep,
  type AssistTimes,
} from "./assistanceConfig";

/**
 * Relógio da assistência automática: conta o tempo sem progresso e sobe as etapas permitidas pela
 * faixa (`assistanceConfig`). Nada bloqueia nem empurra a tela; os destaques somem assim que o
 * jogador volta a jogar.
 *
 * - O tempo só corre na vez do jogador, sem nada na frente e com o app visível.
 * - Tocar numa peça ou numa casa (`interact`) apaga os destaques e recomeça a contagem, mas
 *   mantém os erros; letra certa, troca de palavra (`resetKey`) e partida nova zeram tudo.
 * - Sugestão nova (`softKey`, quando a anterior deixou de valer) também recomeça a contagem e
 *   mantém os erros.
 * - 2 letras erradas pulam para a etapa da letra e da casa (3), nunca acima do teto da faixa.
 */
export const STUCK_TICK_MS = 500;
/** Letras erradas que antecipam a etapa da letra e da casa. */
export const STUCK_WRONG = 2;

export type StuckStep = AssistStep;
export type StuckReason = "idle" | "wrong_letters";
export type StuckState = {
  step: StuckStep;
  /** Tempo sem progresso contado (só enquanto a ajuda está ativa). */
  elapsed: number;
  wrong: number;
  reason: StuckReason | null;
};
export type StuckAction =
  /** Tempo total sem progresso (valor absoluto, contado fora do estado). */
  | { type: "at"; elapsed: number; steps: StuckStep[]; times?: AssistTimes }
  | { type: "wrongLetter"; steps: StuckStep[] }
  /** Tocou numa peça ou casa, ou a sugestão mudou: recomeça a contagem, mantém os erros. */
  | { type: "interact" }
  | { type: "reset" };

export const stuckInitial: StuckState = {
  step: 0,
  elapsed: 0,
  wrong: 0,
  reason: null,
};

/** Maior etapa permitida cujo tempo já passou. */
export const stepAt = (
  ms: number,
  steps: StuckStep[],
  t: AssistTimes = ASSIST_MS,
): StuckStep =>
  steps.reduce<StuckStep>(
    (m, s) => (s > 0 && ms >= t[s as 1] && s > m ? s : m),
    0,
  );

/** Máquina de estados: a etapa só sobe (nunca regride) até um `interact` ou `reset`. */
export function stuckReducer(s: StuckState, a: StuckAction): StuckState {
  switch (a.type) {
    case "reset":
      return s === stuckInitial ? s : stuckInitial;
    case "interact":
      return s.step === 0 && s.elapsed === 0
        ? s
        : { ...s, step: 0, elapsed: 0, reason: null };
    case "at": {
      const target = stepAt(a.elapsed, a.steps, a.times);
      return target > s.step
        ? { ...s, elapsed: a.elapsed, step: target, reason: s.reason ?? "idle" }
        : { ...s, elapsed: a.elapsed };
    }
    case "wrongLetter": {
      const wrong = s.wrong + 1;
      const target =
        wrong >= STUCK_WRONG ? highestUpTo(a.steps, 3) : (0 as StuckStep);
      return target > s.step
        ? { ...s, wrong, step: target, reason: "wrong_letters" }
        : { ...s, wrong };
    }
  }
}

export type StuckCell = { key: string; letter: string };

/**
 * Liga a máquina à partida.
 * - `activeRef`: vez do jogador, sem coach, janela, dica do tour ou vídeo na frente (lido a cada
 *   passo do relógio). Fora disso o relógio para (e o app em segundo plano também para).
 * - `canAdvance`: lido a cada passo; com o relógio da vez ligado, falso quando sobra pouco tempo.
 * - `letters`: as letras da grade (`session.letters`). Erro é só uma letra errada que FICA numa
 *   casa da palavra selecionada (comparando com a grade anterior): escolher ou tirar uma letra não
 *   conta, arrastar por várias casas conta uma vez e um novo render não conta de novo.
 */
export function useStuckHelp(o: {
  enabled: boolean;
  activeRef: { readonly current: boolean };
  steps: StuckStep[];
  times?: AssistTimes;
  resetKey: string;
  softKey?: string;
  letters: Record<string, string> | undefined;
  cells: StuckCell[];
  canAdvance?: () => boolean;
  onStep?: (step: StuckStep, reason: StuckReason) => void;
  onWrong?: () => void;
}) {
  const {
    enabled,
    activeRef,
    steps,
    times = ASSIST_MS,
    resetKey,
    softKey,
    letters,
    cells,
    canAdvance,
    onStep,
    onWrong,
  } = o;
  const [state, dispatch] = useReducer(stuckReducer, stuckInitial);
  const [visible, setVisible] = useState(
    () => typeof document === "undefined" || !document.hidden,
  );
  useEffect(() => {
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const running = enabled && visible;
  // Valores mais recentes para o relógio e os efeitos (atualizados antes dos efeitos do mesmo render).
  const latest = useRef({
    steps,
    cells,
    enabled,
    onStep,
    onWrong,
    times,
    state,
    canAdvance,
  });
  useLayoutEffect(() => {
    latest.current = {
      steps,
      cells,
      enabled,
      onStep,
      onWrong,
      times,
      state,
      canAdvance,
    };
  });
  // O tempo corre num ref e só vira estado quando a etapa muda: a página não redesenha a cada meio
  // segundo. `known` guarda a etapa já pedida (o estado pode chegar só no próximo desenho).
  const elapsed = useRef(0);
  const known = useRef<StuckStep>(0);
  const restart = (type: "interact" | "reset") => {
    elapsed.current = 0;
    known.current = 0;
    dispatch({ type });
  };
  // Um intervalo só, limpo ao pausar, ao desmontar e ao trocar de partida.
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => {
      if (!activeRef.current) return;
      elapsed.current += STUCK_TICK_MS;
      const {
        state: now,
        times: tt,
        steps: ss,
        canAdvance: ok,
      } = latest.current;
      const target = stepAt(elapsed.current, ss, tt);
      if (target <= Math.max(known.current, now.step)) return;
      if (ok && !ok()) return;
      known.current = target;
      dispatch({ type: "at", elapsed: elapsed.current, steps: ss, times: tt });
    }, STUCK_TICK_MS);
    return () => window.clearInterval(t);
  }, [running, resetKey, activeRef]);
  useEffect(() => {
    restart("reset");
  }, [resetKey, enabled]);
  // Sugestão nova: recomeça a contagem (antes do efeito das letras, para um erro do mesmo desenho
  // ainda contar).
  useEffect(() => {
    restart("interact");
  }, [softKey]);
  // Letras: compara a grade nova com a anterior (por casa), nunca o render.
  const prev = useRef(letters);
  useEffect(() => {
    const before = prev.current ?? {};
    const now = letters ?? {};
    prev.current = letters;
    if (!latest.current.enabled || !activeRef.current || before === now) return;
    let right = false;
    let wrong = 0;
    for (const c of latest.current.cells) {
      const l = now[c.key];
      if (!l || l === before[c.key]) continue;
      if (l === c.letter) right = true;
      else wrong++;
    }
    if (right) restart("reset");
    else
      for (let i = 0; i < wrong; i++) {
        latest.current.onWrong?.();
        dispatch({ type: "wrongLetter", steps: latest.current.steps });
      }
  }, [letters, activeRef]);
  // Medição: cada etapa alcançada é avisada uma vez, na ordem (mesmo se duas chegarem no mesmo
  // render); o ref segura a última avisada, então o efeito repetido do StrictMode não avisa de novo.
  const reported = useRef(0);
  useEffect(() => {
    if (state.step === 0) {
      reported.current = 0;
      return;
    }
    if (!state.reason) return;
    for (const s of latest.current.steps)
      if (s > reported.current && s <= state.step)
        latest.current.onStep?.(s, state.reason);
    reported.current = Math.max(reported.current, state.step);
  }, [state.step, state.reason]);
  const step: StuckStep = enabled ? state.step : 0;
  return {
    step,
    reason: state.reason,
    wrong: state.wrong,
    /** Progresso (Dica usada): zera tudo. */
    progress: () => restart("reset"),
    /** Tocou numa peça ou casa: apaga os destaques e recomeça a contagem, mantendo os erros. */
    interact: () => restart("interact"),
  };
}
