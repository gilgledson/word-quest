import { describe, expect, it } from "vitest";
import {
  autonomyOf,
  commitEvidence,
  competencies,
  diagnose,
  emptyMastery,
  loadMastery,
  MASTERY_THRESHOLDS,
  MASTERY_VERSION,
  MASTERY_WEIGHTS,
  masteryScore,
  mechanicsProven,
  UNKNOWN_COMPETENCY,
  type MasteryState,
  type WordMasterySample,
} from "../game/mastery";
import {
  ASSIST_MS,
  resolveAssistance,
  type Assistance,
} from "../features/puzzle/assistanceConfig";

let seq = 0;
const mk = (o: Partial<WordMasterySample> = {}): WordMasterySample => ({
  id: `m:${seq++}`,
  matchId: "m",
  wordId: `w${seq}`,
  outcome: "completed",
  correctPlacements: 4,
  incorrectPlacements: 0,
  invalidConfirmations: 0,
  hintUsed: false,
  hintFree: false,
  freeHintOffered: false,
  highestAssistanceShown: 0,
  followedStep: 0,
  idleEpisodes: 0,
  assistEligible: true,
  activeDurationMs: 20_000,
  timestamp: 0,
  ...o,
});

/** Joga `matches` partidas de `words` palavras com o perfil dado; devolve o estado e as mudanças. */
function play(
  start: MasteryState | undefined,
  matches: number,
  words: number,
  profile: (i: number) => Partial<WordMasterySample>,
  mech = { placements: 4, confirmations: 1, failures: 0 },
) {
  let st = start;
  const changes: string[] = [];
  for (let m = 0; m < matches; m++) {
    const matchId = `match-${seq++}`;
    for (let w = 0; w < words; w++) {
      const r = commitEvidence(st, {
        matchId,
        samples: [mk({ matchId, id: `${matchId}:${w}`, ...profile(w) })],
        mechanics: mech,
      });
      st = r.state;
      if (r.change)
        changes.push(`${r.change.from}→${r.change.to} (${r.change.reason})`);
    }
  }
  return { st: st!, changes };
}
const independent = () => ({});
const struggling = () => ({
  outcome: "difficulty" as const,
  correctPlacements: 1,
  incorrectPlacements: 3,
  idleEpisodes: 2,
});

describe("Índice de Domínio (fórmula e competências)", () => {
  it("pesos somam 1 e a fórmula é a ponderada", () => {
    const sum = Object.values(MASTERY_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1);
    const c = {
      autonomy: 100,
      accuracy: 80,
      mechanicalMastery: 60,
      fluency: 40,
      consistency: 20,
    };
    expect(masteryScore(c)).toEqual({
      score: Math.round(35 + 20 + 12 + 4 + 2),
      known: true,
    });
  });
  it("competência sem evidência é desconhecida e entra baixa (não infla)", () => {
    const c = competencies(emptyMastery());
    expect(Object.values(c).every((x) => x === null)).toBe(true);
    expect(masteryScore(c)).toEqual({
      score: UNKNOWN_COMPETENCY,
      known: false,
    });
  });
  it("assistência mostrada quase não pesa; seguida pesa por etapa; Dica pesa mais", () => {
    const v = (o: Partial<WordMasterySample>) => autonomyOf(mk(o))!;
    expect(v({})).toBe(1);
    expect(v({ highestAssistanceShown: 1 })).toBeGreaterThan(
      v({ highestAssistanceShown: 3 }),
    );
    expect(v({ highestAssistanceShown: 4 })).toBeGreaterThanOrEqual(0.9);
    expect(v({ followedStep: 2 })).toBeGreaterThan(v({ followedStep: 3 }));
    expect(v({ followedStep: 3 })).toBeGreaterThan(v({ followedStep: 4 }));
    expect(v({ followedStep: 4 })).toBeGreaterThan(v({ hintUsed: true }));
    expect(v({ hintUsed: true })).toBeGreaterThan(v({ outcome: "difficulty" }));
  });
  it("rival fechou, partida acabou ou deixou sem dificuldade: neutro (não zera a autonomia)", () => {
    for (const outcome of ["rival_closed", "match_ended", "abandoned"] as const)
      expect(autonomyOf(mk({ outcome }))).toBeNull();
    const { st } = play(undefined, 2, 5, (i) =>
      i % 2 ? { outcome: "rival_closed" } : {},
    );
    expect(competencies(st).autonomy).toBe(100);
  });
  it("precisão: desconhecida com poucas letras; confirmação inválida pesa metade", () => {
    let st = emptyMastery();
    st = { ...st, samples: [mk({ correctPlacements: 3 })] };
    expect(competencies(st).accuracy).toBeNull();
    st = {
      ...st,
      samples: [
        mk({ correctPlacements: 8, incorrectPlacements: 2 }),
        mk({ correctPlacements: 0, invalidConfirmations: 2 }),
      ],
    };
    expect(competencies(st).accuracy).toBe(
      Math.round((9 / (8 + 2 + 1 + 2)) * 100),
    );
  });
  it("domínio mecânico: só pôr letra e confirmar, pela taxa de falha de INTERAÇÃO", () => {
    const base = emptyMastery().mechanics;
    expect(
      mechanicsProven({
        ...base,
        placements: 6,
        confirmations: 3,
        matches: ["a", "b"],
      }),
    ).toBe(true);
    // Sem remover, trocar de pista ou esperar a vez: não é exigido.
    expect(
      mechanicsProven({
        ...base,
        placements: 6,
        confirmations: 3,
        matches: ["a"],
      }),
    ).toBe(false);
    expect(
      mechanicsProven({
        ...base,
        placements: 6,
        confirmations: 3,
        failures: 3,
        matches: ["a", "b"],
      }),
    ).toBe(false);
  });
  it("erro de resposta não derruba o domínio mecânico; fluidez também não", () => {
    const { st } = play(undefined, 3, 4, struggling);
    const c = competencies(st);
    expect(c.mechanicalMastery).toBe(100);
    expect(c.autonomy).toBe(0);
    expect(c.fluency).toBeLessThan(50);
    expect(st.handRetired).toBe(true);
  });
  it("consistência não exige vitória (não há campo de vitória)", () => {
    const { st } = play(undefined, 3, 4, independent);
    expect(competencies(st).consistency).toBe(100);
  });
});

describe("Índice de Domínio (histórico)", () => {
  it("versão gravada; outra versão recomeça; históricos limitados", () => {
    expect(emptyMastery().version).toBe(MASTERY_VERSION);
    expect(
      loadMastery({ ...emptyMastery(), version: 99, samples: [mk()] }).samples,
    ).toEqual([]);
    const { st } = play(undefined, 15, 4, independent);
    expect(st.samples).toHaveLength(MASTERY_THRESHOLDS.historySize);
    expect(st.matches).toHaveLength(MASTERY_THRESHOLDS.matchHistory);
    expect(st.mechanics.matches.length).toBeLessThanOrEqual(10);
  });
  it("a mesma palavra na mesma partida não conta duas vezes", () => {
    const s = mk({ id: "p:w1" });
    let st = commitEvidence(undefined, { matchId: "p", samples: [s] }).state;
    st = commitEvidence(st, {
      matchId: "p",
      samples: [{ ...s, correctPlacements: 9 }],
    }).state;
    expect(st.samples).toHaveLength(1);
    expect(st.samples[0].correctPlacements).toBe(9);
  });
});

describe("Índice de Domínio (modos e histerese)", () => {
  it("iniciante: sem evidência mínima nada é reduzido", () => {
    const { st, changes } = play(undefined, 1, 3, independent);
    expect(st.recommended).toBe("full");
    expect(changes).toEqual([]);
  });
  it("independente: reduz no máximo um nível por partida e só entra em standby com todos os mínimos", () => {
    const { st, changes } = play(undefined, 6, 4, independent);
    expect(changes).toEqual([
      "full→moderate (score_rose)",
      "moderate→light (score_rose)",
      "light→minimal (score_rose)",
      "minimal→standby (mastery_reached)",
    ]);
    expect(st.recommended).toBe("standby");
    const d = diagnose(st);
    expect(d.eligibleSamples).toBeGreaterThanOrEqual(12);
    expect(d.matches).toBeGreaterThanOrEqual(3);
  });
  it("sugestões desligadas (sem elegibilidade): não chega ao standby, mas a coleta continua", () => {
    const { st } = play(undefined, 5, 4, () => ({ assistEligible: false }));
    expect(st.samples.length).toBeGreaterThan(0);
    expect(st.recommended).not.toBe("standby");
  });
  it("a mão sai com o domínio mecânico comprovado, antes do standby", () => {
    const { st } = play(undefined, 2, 3, struggling);
    expect(st.handRetired).toBe(true);
    expect(st.recommended).not.toBe("standby");
  });
  it("uma charada difícil não reativa; dificuldade recorrente volta para minimal e sobe um nível por vez", () => {
    let { st } = play(undefined, 6, 4, independent);
    expect(st.recommended).toBe("standby");
    st = play(st, 1, 1, struggling).st;
    expect(st.recommended).toBe("standby");
    const back = play(st, 1, 2, struggling);
    expect(back.st.recommended).toBe("minimal");
    expect(back.changes).toEqual(["standby→minimal (recurring_difficulty)"]);
    expect(back.st.lastChange?.reason).toBe("recurring_difficulty");
    const more = play(back.st, 1, 1, struggling);
    expect(more.st.recommended).toBe("light");
    // Erros de resposta não trazem a mão de volta.
    expect(more.st.handRetired).toBe(true);
  });
  it("depois de reativar: palavras boas não aumentam a ajuda nem voltam direto ao standby", () => {
    let { st } = play(undefined, 6, 4, independent);
    st = play(st, 1, 3, struggling).st;
    expect(st.recommended).toBe("minimal");
    const good = play(st, 1, 2, independent);
    expect(good.st.recommended).toBe("minimal");
    expect(good.changes).toEqual([]);
    // Só com a janela limpa (sem 3 de 5 com dificuldade) ele volta a reduzir.
    const later = play(good.st, 2, 4, independent);
    expect(later.st.recommended).toBe("standby");
  });
  it("na mesma partida a ajuda diminui no máximo um nível", () => {
    const { st } = play(undefined, 2, 1, independent);
    const one = play(st, 1, 8, independent);
    expect(one.changes.length).toBeLessThanOrEqual(1);
  });
  it("falhas de interação recorrentes trazem a mão de volta", () => {
    let { st } = play(undefined, 3, 3, independent);
    expect(st.handRetired).toBe(true);
    st = play(st, 2, 4, independent, {
      placements: 1,
      confirmations: 0,
      failures: 4,
    }).st;
    expect(st.handRetired).toBe(false);
  });
});

describe("resolveAssistance (política)", () => {
  const base: Assistance = {
    tier: "1-5",
    phaseTier: "1-5",
    steps: [1, 2, 3, 4, 5],
    times: ASSIST_MS,
  };
  const mastery = (
    recommended: MasteryState["recommended"],
    handRetired = false,
  ) => ({
    recommended,
    handRetired,
  });
  it("em observe e disabled devolve exatamente a v3", () => {
    for (const control of ["observe", "disabled"] as const)
      expect(
        resolveAssistance({
          base,
          control,
          mastery: mastery("standby", true),
          contextual: false,
        }),
      ).toBe(base);
  });
  it("modo competitivo ou preferência desligada (base vazia): nada, mesmo em active", () => {
    expect(
      resolveAssistance({
        base: undefined,
        control: "active",
        mastery: mastery("full"),
        contextual: true,
      }),
    ).toBeUndefined();
  });
  it("active: mínimo entre o teto da fase e o modo; sem mão com domínio mecânico", () => {
    const r = (m: MasteryState["recommended"], hand = false, ctx = false) =>
      resolveAssistance({
        base,
        control: "active",
        mastery: mastery(m, hand),
        contextual: ctx,
      })!.steps;
    expect(r("full")).toEqual([1, 2, 3, 4, 5]);
    expect(r("full", true)).toEqual([1, 2, 3, 5]);
    expect(r("light")).toEqual([1, 2, 5]);
    expect(r("standby")).toEqual([]);
    expect(r("standby", false, true)).toEqual([1]);
    const phase = { ...base, steps: [1] as Assistance["steps"] };
    expect(
      resolveAssistance({
        base: phase,
        control: "active",
        mastery: mastery("full"),
        contextual: false,
      })!.steps,
    ).toEqual([1]);
  });
});
