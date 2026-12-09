import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  positions,
  PuzzleValidator,
  type Puzzle,
  type PuzzleWord,
  type Session,
} from "../../game/crossword-engine";
import {
  commitEvidence,
  diagnose,
  IDLE_EPISODE_MS,
  loadMastery,
  MASTERY_CONTROL_DEFAULT,
  MASTERY_VERSION,
  type MasteryControlMode,
  type WordMasterySample,
  type WordOutcome,
} from "../../game/mastery";
import { track } from "../../services/telemetry";
import { usePlayer } from "../../stores/player";

/** Chave para forçar o modo de controle, só em build de desenvolvimento. */
export const MASTERY_DEV_KEY = "wordquest.masteryControl";

/**
 * Modo do Índice de Domínio. No app publicado vale sempre o padrão (`observe`: calcula e grava,
 * sem mexer na assistência da v3). Em desenvolvimento, `localStorage[MASTERY_DEV_KEY]` força outro.
 */
export function masteryControl(): MasteryControlMode {
  if (import.meta.env.DEV) {
    try {
      const v = localStorage.getItem(MASTERY_DEV_KEY);
      if (v === "disabled" || v === "observe" || v === "active") return v;
    } catch {
      /* sem armazenamento: padrão */
    }
  }
  return MASTERY_CONTROL_DEFAULT;
}

/**
 * Id de cada partida para o índice: a `sessionKey` se repete ao jogar a mesma fase de novo, então
 * cada partida (sessão + semente) ganha um carimbo na primeira vez em que aparece. Vale enquanto o
 * app estiver aberto (sair e voltar à partida mantém o id).
 */
const MATCH_IDS = new Map<string, string>();
const matchIdFor = (key: string, sessionKey: string) => {
  let id = MATCH_IDS.get(key);
  if (!id) {
    id = `${sessionKey}@${Date.now().toString(36)}`;
    MATCH_IDS.set(key, id);
  }
  return id;
};

/** Palavra aceita pelo motor: todas as casas certas e travadas. */
export const wordAccepted = (w: PuzzleWord, s: Session) =>
  PuzzleValidator.correct(w, s) &&
  positions(w).every((c) => s.locked.includes(c.key));

type Acc = {
  wordId: string;
  incorrect: number;
  invalid: number;
  hint: boolean;
  hintFree: boolean;
  freeOffer: boolean;
  shown: number;
  followed: number;
  idle: number;
  activeMs: number;
  eligible: boolean;
};
const newAcc = (wordId: string, eligible: boolean): Acc => ({
  wordId,
  incorrect: 0,
  invalid: 0,
  hint: false,
  hintFree: false,
  freeOffer: false,
  shown: 0,
  followed: 0,
  idle: 0,
  activeMs: 0,
  eligible,
});
/** Palavra sem conclusão só vira amostra com evidência suficiente (não é só um toque de passagem). */
const hasEvidence = (a: Acc, right: number) =>
  right + a.incorrect >= 2 ||
  a.invalid >= 1 ||
  a.activeMs >= 20_000 ||
  a.idle >= 1 ||
  a.hint;
const showedDifficulty = (a: Acc) =>
  a.incorrect >= 2 || a.idle >= 1 || a.invalid >= 1 || a.hint;

/**
 * Coleta as evidências do Índice de Domínio na partida, sem depender da assistência estar na tela
 * (continua em "standby" e com as sugestões desligadas). Uma amostra por palavra e partida: trocar
 * de pista e voltar continua a mesma amostra, até a palavra fechar ou a partida acabar.
 *
 * Fica de fora: tutorial e coach (quem chama passa `collect: false`), jogadas do rival, letras
 * postas pela Dica, Online e Desafio do Dia. Erro de resposta conta na precisão, nunca como falha
 * de interação (essas vêm de `noteFailure`).
 */
export function useMasteryTracker(o: {
  collect: boolean;
  control: MasteryControlMode;
  puzzle: Puzzle | undefined;
  session: Session | undefined;
  sessionKey: string;
  selected: string | undefined;
  /** Vez do jogador sem nada na frente (o mesmo `activeRef` da assistência). */
  activeRef: { readonly current: boolean };
  finished: boolean;
  /** A assistência automática está ligada e permitida nesta partida. */
  assistEligible: boolean;
}) {
  const {
    collect,
    control,
    puzzle,
    session,
    sessionKey,
    selected,
    activeRef,
    finished,
    assistEligible,
  } = o;
  const on = collect && control !== "disabled";
  // Partida = sessão + semente (reiniciar troca a semente; a mesma fase jogada de novo também).
  const matchKey = `${sessionKey}|${session?.versus.seed ?? ""}`;
  const matchId = useRef("");
  const accs = useRef(new Map<string, Acc>());
  const mech = useRef({ placements: 0, confirmations: 0, failures: 0 });
  const done = useRef(new Set<string>());
  // Casas que o jogador acertou e as já creditadas a uma amostra: uma casa cruzada conta uma vez
  // só, para a primeira palavra que fechar com ela (trocar de pista não duplica nem perde acertos).
  const rightCells = useRef(new Set<string>());
  const credited = useRef(new Set<string>());
  const sinceProgress = useRef(0);
  const hintPending = useRef(false);
  const live = useRef(false);
  const [contextual, setContextual] = useState(false);
  const latest = useRef({
    on,
    puzzle,
    session,
    selected,
    assistEligible,
    control,
  });
  useLayoutEffect(() => {
    latest.current = { on, puzzle, session, selected, assistEligible, control };
  });

  const acc = (wordId: string) => {
    let a = accs.current.get(wordId);
    if (!a) {
      a = newAcc(wordId, latest.current.assistEligible);
      accs.current.set(wordId, a);
    }
    return a;
  };
  const rightIn = (wordId: string) => {
    const w = latest.current.puzzle?.words.find((x) => x.id === wordId);
    return w
      ? positions(w)
          .map((c) => c.key)
          .filter((k) => rightCells.current.has(k) && !credited.current.has(k))
      : [];
  };
  const evidence = (a: Acc) => hasEvidence(a, rightIn(a.wordId).length);
  const toSample = (a: Acc, outcome: WordOutcome): WordMasterySample => {
    const right = rightIn(a.wordId);
    for (const k of right) credited.current.add(k);
    return sample(a, outcome, right.length);
  };
  const sample = (
    a: Acc,
    outcome: WordOutcome,
    correct: number,
  ): WordMasterySample => ({
    id: `${matchId.current}:${a.wordId}`,
    matchId: matchId.current,
    wordId: a.wordId,
    outcome,
    correctPlacements: correct,
    incorrectPlacements: a.incorrect,
    invalidConfirmations: a.invalid,
    hintUsed: a.hint,
    hintFree: a.hintFree,
    freeHintOffered: a.freeOffer,
    highestAssistanceShown: a.shown,
    followedStep: a.followed,
    idleEpisodes: a.idle,
    assistEligible: a.eligible,
    activeDurationMs: a.activeMs,
    timestamp: Date.now(),
  });
  /** Grava amostras e evidência mecânica pendente; avalia o índice só aqui. */
  const flush = (samples: WordMasterySample[]) => {
    const m = mech.current;
    if (!samples.length && !m.placements && !m.confirmations && !m.failures)
      return;
    mech.current = { placements: 0, confirmations: 0, failures: 0 };
    let change: ReturnType<typeof commitEvidence>["change"];
    let count = 0;
    usePlayer.getState().update((p) => {
      const r = commitEvidence(p.mastery, {
        matchId: matchId.current,
        samples,
        mechanics: m,
      });
      change = r.change;
      count = r.state.samples.length;
      return { ...p, mastery: r.state };
    });
    if (!change) return;
    track("mastery_mode_changed", {
      from: change.from ?? "",
      to: change.to,
      reason: change.reason,
      score_bucket: Math.floor(change.score / 10) * 10,
      control: latest.current.control,
      mastery_version: MASTERY_VERSION,
      samples: count,
    });
    if (import.meta.env.DEV)
      console.info(
        "[mastery]",
        change,
        diagnose(loadMastery(usePlayer.getState().player.mastery)),
      );
  };
  /** Fecha as palavras abertas (fim ou saída da partida). */
  const closeAll = (ended: boolean) => {
    const s = latest.current.session;
    const pz = latest.current.puzzle;
    const out: WordMasterySample[] = [];
    for (const a of accs.current.values()) {
      if (done.current.has(a.wordId)) continue;
      done.current.add(a.wordId);
      const w = pz?.words.find((x) => x.id === a.wordId);
      const closedByRival = !!(w && s && wordAccepted(w, s));
      if (!closedByRival && !evidence(a)) continue;
      out.push(
        toSample(
          a,
          closedByRival
            ? "rival_closed"
            : showedDifficulty(a)
              ? "difficulty"
              : ended
                ? "match_ended"
                : "abandoned",
        ),
      );
    }
    flush(out);
  };

  // Partida nova: zera o acompanhamento; ao sair de uma partida em andamento, fecha o que estava
  // aberto (abandono, ou dificuldade se houve sinais).
  useEffect(() => {
    matchId.current = matchIdFor(matchKey, sessionKey);
    accs.current = new Map();
    done.current = new Set();
    rightCells.current = new Set();
    credited.current = new Set();
    mech.current = { placements: 0, confirmations: 0, failures: 0 };
    sinceProgress.current = 0;
    live.current = false;
    setContextual(false);
    return () => {
      if (live.current && latest.current.on) closeAll(false);
      live.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchKey]);
  useEffect(() => {
    if (!on) return;
    if (!finished) {
      live.current = true;
      return;
    }
    if (!live.current) return; // partida já terminada ao abrir: nada a avaliar
    live.current = false;
    closeAll(true);
    MATCH_IDS.delete(matchKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, on, matchKey]);

  // Relógio próprio do tempo ativo (independente da assistência): episódios parados de 15 s.
  const [visible, setVisible] = useState(
    () => typeof document === "undefined" || !document.hidden,
  );
  useEffect(() => {
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  useEffect(() => {
    if (!on || !visible) return;
    const t = window.setInterval(() => {
      const word = latest.current.selected;
      if (!activeRef.current || !word || done.current.has(word)) return;
      const a = acc(word);
      a.activeMs += 500;
      sinceProgress.current += 500;
      if (sinceProgress.current >= IDLE_EPISODE_MS) {
        a.idle += 1;
        sinceProgress.current = 0;
        // Ajuda contextual (em "standby"): só depois de 3 episódios parados nesta palavra (45 s).
        if (a.idle >= 3) setContextual(true);
      }
    }, 500);
    return () => window.clearInterval(t);
  }, [on, visible, activeRef]);

  // Troca de palavra: a ajuda contextual é da palavra (não vale para a próxima).
  useEffect(() => {
    sinceProgress.current = 0;
    setContextual(false);
  }, [selected]);

  // Letras do jogador, casa a casa (re-render, escolher, tirar ou arrastar não contam).
  const prev = useRef(session?.letters);
  useEffect(() => {
    const before = prev.current ?? {};
    const now = session?.letters ?? {};
    prev.current = session?.letters;
    if (!on || !puzzle || before === now) return;
    if (hintPending.current) {
      hintPending.current = false;
      return; // letras da Dica não são habilidade do jogador
    }
    // Letras na vez do jogador são dele (a Dica já saiu acima; o rival joga na vez dele). Não
    // depende de haver dica do tour ou outra camada na tela.
    if (session?.versus.turn !== "p") return;
    for (const [key, letter] of Object.entries(now)) {
      if (!letter || before[key] === letter) continue;
      // Letra do jogador entra pendente: casa já travada é jogada do rival (que devolve a vez no
      // mesmo passo) e casa revelada é da Dica.
      if (session?.locked.includes(key) || session?.hinted?.includes(key))
        continue;
      const words = puzzle.words.filter((w) =>
        positions(w).some((c) => c.key === key),
      );
      const w = words.find((x) => x.id === selected) ?? words[0];
      if (!w || done.current.has(w.id)) continue;
      const right = positions(w).find((c) => c.key === key)?.letter === letter;
      const a = acc(w.id);
      if (right) {
        rightCells.current.add(key);
        sinceProgress.current = 0;
      } else {
        a.incorrect += 1;
        if (a.incorrect >= 2) setContextual(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.letters]);

  // O rival fechou uma palavra em andamento: neutra (não é falta de autonomia).
  useEffect(() => {
    if (!on || !puzzle || !session || session.versus.turn === "p") return;
    const out: WordMasterySample[] = [];
    for (const a of accs.current.values()) {
      if (done.current.has(a.wordId)) continue;
      const w = puzzle.words.find((x) => x.id === a.wordId);
      if (w && wordAccepted(w, session)) {
        done.current.add(a.wordId);
        out.push(toSample(a, "rival_closed"));
      }
    }
    if (out.length) flush(out);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.locked]);

  const guard = () => latest.current.on;
  return {
    /** Em "standby": dificuldade nesta palavra (2 erros ou 45 s parado) libera só a pista. */
    contextual,
    /** Letra posta com sucesso pelo jogador (interação essencial). */
    notePlace: () => {
      if (guard()) mech.current.placements += 1;
    },
    /** Falha de interação: letra sem pista, soltar fora da grade, banco na vez do rival. */
    noteFailure: () => {
      if (guard()) mech.current.failures += 1;
    },
    /**
     * Confirmação processada: as casas recusadas contam como confirmação inválida na palavra delas;
     * as palavras aceitas fecham agora (avaliação do índice).
     */
    noteConfirm: (wrongCells: string[], acceptedWords: string[]) => {
      if (!guard()) return;
      const pz = latest.current.puzzle;
      mech.current.confirmations += 1;
      if (wrongCells.length && pz) {
        const ws = new Set<string>();
        for (const key of wrongCells) {
          const w =
            pz.words.find(
              (x) =>
                x.id === latest.current.selected &&
                positions(x).some((c) => c.key === key),
            ) ?? pz.words.find((x) => positions(x).some((c) => c.key === key));
          if (w && !done.current.has(w.id)) ws.add(w.id);
        }
        for (const id of ws) acc(id).invalid += 1;
      }
      const out: WordMasterySample[] = [];
      for (const id of acceptedWords) {
        if (done.current.has(id)) continue;
        done.current.add(id);
        out.push(toSample(acc(id), "completed"));
      }
      if (out.length) sinceProgress.current = 0;
      flush(out);
    },
    noteHint: (wordId: string, free: boolean) => {
      if (!guard()) return;
      hintPending.current = true;
      const a = acc(wordId);
      a.hint = true;
      a.hintFree = a.hintFree || free;
    },
    /** Etapa mostrada (1–4) para a palavra da sugestão; a 5 (Dica grátis) vai à parte. */
    noteShown: (wordId: string, step: number) => {
      if (!guard()) return;
      if (step >= 5) {
        const word = latest.current.selected;
        if (word && !done.current.has(word)) acc(word).freeOffer = true;
        return;
      }
      const a = acc(wordId);
      a.shown = Math.max(a.shown, step);
    },
    noteFollowed: (wordId: string, step: number) => {
      if (!guard()) return;
      const a = acc(wordId);
      a.followed = Math.max(a.followed, step);
    },
  };
}

/**
 * Diagnóstico do Índice de Domínio, só em build de desenvolvimento (no app publicado não existe):
 * `window.__wqMastery()` no console mostra IDJ, competências, amostras, modo recomendado, modo
 * aplicado e a razão da última transição.
 */
export function masteryDiagnostics() {
  const st = loadMastery(usePlayer.getState().player.mastery);
  const d = diagnose(st);
  const control = masteryControl();
  return {
    ...d,
    control,
    applied: control === "active" ? d.recommended : "v3",
    lastSamples: st.samples.slice(-5).map((s) => ({
      word: s.wordId,
      outcome: s.outcome,
      right: s.correctPlacements,
      wrong: s.incorrectPlacements,
      shown: s.highestAssistanceShown,
      followed: s.followedStep,
      hint: s.hintUsed,
      idle: s.idleEpisodes,
    })),
  };
}
if (import.meta.env.DEV && typeof window !== "undefined")
  (window as unknown as { __wqMastery?: () => unknown }).__wqMastery =
    masteryDiagnostics;
