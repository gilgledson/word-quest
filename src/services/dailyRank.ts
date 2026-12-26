/**
 * Servidor do ranking do desafio diário. O jogo só conversa com `DailyRankBackend`; a versão de
 * verdade (dailyRankFirebase.ts) usa o mesmo login do duelo ao vivo e é baixada só quando é usada.
 * As Functions (dailyStart, dailyFinish, dailyRankClose) estão em functions/index.js.
 */
import {
  closeDay,
  dailyLangOf,
  dateOpen,
  finishProblem,
  rankDay,
  rankOf,
  rowLooks,
  type DailyLang,
  type DailyResult,
} from "../../functions/dailyRank.js";
import {
  closedUnpaid,
  dailyRecord,
  isRankedSeed,
  patchDailyRecord,
  payDailyResult,
  pendingFinishes,
  setDailyRecord,
  type PracticeReason,
} from "../game/dailyRank";
import { isPlus } from "../game/premium";
import { serverLang } from "../i18n";
import { coinSource } from "./coinFlow";
import { dailyRankFlag } from "./featureFlags";
import { onlineConfigured } from "./firebaseConfig";
import type { Player } from "./repository";
import { track } from "./telemetry";

/** Linha do ranking do dia, como fica em `dailyRank/{idioma}/{data}/{uid}`. */
export interface DailyRankEntry {
  uid: string;
  name: string;
  avatar: string;
  frame?: string;
  plus?: boolean;
  score: number;
  ms?: number;
  at?: number;
}
/** O que o aparelho manda no fim da partida (o servidor mede o tempo e põe a hora). */
export interface DailyFinishInput {
  score: number;
  name: string;
  avatar: string;
  frame?: string;
  plus?: boolean;
}
/** Recusa do servidor (o motivo vai para a medição e para o aviso na tela). */
export class DailyRankRefused extends Error {
  constructor(readonly reason: PracticeReason) {
    super(reason);
  }
}

export interface DailyRankBackend {
  uid(): Promise<string>;
  /** Registra o começo da partida que vale. `ranked: false`: hoje ela já foi jogada. */
  start(lang: DailyLang, date: string): Promise<{ ranked: boolean }>;
  /** Fim da partida que vale. Lança `DailyRankRefused` quando o servidor recusa. */
  finish(
    lang: DailyLang,
    date: string,
    input: DailyFinishInput,
  ): Promise<{ rank: number; size: number }>;
  /** As `n` melhores linhas do dia, já em ordem. */
  top(lang: DailyLang, date: string, n: number): Promise<DailyRankEntry[]>;
  /** Linhas com `score` pontos ou mais (as que podem estar à frente de quem fez `score`). */
  atLeast(
    lang: DailyLang,
    date: string,
    score: number,
  ): Promise<DailyRankEntry[]>;
  /** Quantos entraram no ranking do dia. */
  count(lang: DailyLang, date: string): Promise<number>;
  /** Resultado do jogador no dia fechado (`null` antes do fechamento ou sem partida). */
  result(lang: DailyLang, date: string): Promise<DailyResult | null>;
}

let backend: Promise<DailyRankBackend> | undefined;
let faked = false;
/** O ranking pode ser usado neste build (servidor configurado e a chave ligada). */
export const dailyRankAvailable = () =>
  (faked || onlineConfigured) && dailyRankFlag();
export const dailyRankBackend = () =>
  (backend ??= import("./dailyRankFirebase").then((m) =>
    m.firebaseDailyRank(),
  ));
/** Só para testes: troca o servidor por um de mentira. */
export const setDailyRankBackend = (fake: DailyRankBackend | undefined) => {
  faked = !!fake;
  backend = fake ? Promise.resolve(fake) : undefined;
};

/** Idioma do ranking deste aparelho. */
export const rankLang = (): DailyLang => dailyLangOf(serverLang());

export interface RankDeps {
  get: () => Player;
  update: (fn: (p: Player) => Player) => void;
}

/** O que vai na linha do ranking além dos pontos. */
const looksOf = (p: Player) => ({
  name: (p.name.trim() || "?").slice(0, 30),
  avatar: p.avatar.slice(0, 40),
  ...(p.frame ? { frame: p.frame.slice(0, 40) } : {}),
  ...(isPlus(p) ? { plus: true } : {}),
});

/**
 * Abriu a partida do desafio de `date`: se for a que vale (semente do dia, sem registro ainda),
 * pede ao servidor para registrar o começo. Partida já começada antes do ranking (`played`) não
 * vale. Sem internet, nada é gravado e a próxima chamada tenta de novo.
 */
export async function startDailyRank(
  deps: RankDeps,
  opts: {
    date: string;
    seed: string | undefined;
    sessionKey: string;
    /** O jogador já tinha feito alguma jogada (ou terminado) nesta partida. */
    played: boolean;
  },
) {
  if (!dailyRankAvailable()) return;
  const { date } = opts;
  if (dailyRecord(deps.get(), date)) return;
  if (!isRankedSeed(opts.seed, opts.sessionKey)) return;
  const lang = rankLang();
  if (opts.played) {
    deps.update((p) =>
      setDailyRecord(p, date, { lang, state: "practice", reason: "before" }),
    );
    return;
  }
  const server = await dailyRankBackend();
  const { ranked } = await server.start(lang, date);
  deps.update((p) =>
    dailyRecord(p, date)
      ? p
      : setDailyRecord(
          p,
          date,
          ranked
            ? { lang, state: "started" }
            : { lang, state: "practice", reason: "already" },
        ),
  );
}

/** Dias em que a falha do começo já foi medida nesta abertura (a nova tentativa vem a cada jogada). */
const startFailures = new Set<string>();
/**
 * O começo da partida que vale não chegou ao servidor (sem internet, login ou Function): mede
 * uma vez por dia e por abertura, com o código do erro, para achar quem joga e nunca entra.
 */
export function reportStartFailure(date: string, error: unknown) {
  if (startFailures.has(date)) return;
  startFailures.add(date);
  const code = (error as { code?: unknown } | undefined)?.code;
  track("daily_rank_start_failed", {
    reason: String(typeof code === "string" ? code : "unknown").slice(0, 40),
    lang: rankLang(),
  });
}

/** Envia ao servidor uma partida que terminou e espera (ou esperava) a internet. */
async function sendFinish(deps: RankDeps, date: string) {
  const rec = dailyRecord(deps.get(), date);
  if (rec?.state !== "started" || typeof rec.score !== "number") return;
  // O envio é opcional: só vai quando o jogador tocou em "Enviar ao ranking".
  if (rec.choice !== "send") return;
  const server = await dailyRankBackend();
  try {
    const { rank, size } = await server.finish(rec.lang, date, {
      score: rec.score,
      ...looksOf(deps.get()),
    });
    deps.update((p) =>
      patchDailyRecord(p, date, { state: "done", rank, size }),
    );
    track("daily_rank_submitted", {
      score: rec.score,
      rank,
      size,
      rank_lang: rec.lang,
    });
  } catch (e) {
    if (!(e instanceof DailyRankRefused)) throw e;
    deps.update((p) =>
      patchDailyRecord(p, date, { state: "practice", reason: e.reason }),
    );
    track("daily_rank_rejected", { reason: e.reason, score: rec.score });
  }
}

/**
 * A partida que vale terminou com `score` pontos: guarda os pontos e envia. Sem internet, os
 * pontos ficam guardados e vão no próximo `syncDailyRank`.
 */
export async function finishDailyRank(
  deps: RankDeps,
  date: string,
  score: number,
) {
  const rec = dailyRecord(deps.get(), date);
  if (rec?.state !== "started") return;
  if (typeof rec.score !== "number")
    deps.update((p) => patchDailyRecord(p, date, { score }));
  await sendFinish(deps, date);
}

/**
 * Escolha do jogador no fim da partida que vale: enviar ao ranking ou não (a partida vira treino).
 * Os eventos medem o interesse na competição (oferecida × enviada × recusada).
 */
export async function chooseDailyRank(
  deps: RankDeps,
  date: string,
  send: boolean,
  source: "resultado" | "diario",
) {
  const rec = dailyRecord(deps.get(), date);
  if (rec?.state !== "started" || typeof rec.score !== "number" || rec.choice)
    return;
  track("daily_rank_choice", {
    choice: send ? "send" : "skip",
    score: rec.score,
    rank_lang: rec.lang,
    source,
  });
  if (!send) {
    deps.update((p) =>
      patchDailyRecord(p, date, {
        choice: "skip",
        state: "practice",
        reason: "declined",
      }),
    );
    return;
  }
  deps.update((p) => patchDailyRecord(p, date, { choice: "send" }));
  await sendFinish(deps, date);
}

/**
 * Envia o que ficou para trás e paga os dias já fechados (uma vez cada). Devolve os resultados que
 * acabaram de chegar, do mais antigo ao mais novo (a janela do prêmio mostra o último).
 */
export async function syncDailyRank(
  deps: RankDeps,
  now = Date.now(),
): Promise<{ date: string; result: DailyResult }[]> {
  if (!dailyRankAvailable()) return [];
  for (const [date] of pendingFinishes(deps.get()))
    await sendFinish(deps, date).catch(() => {});
  const fresh: { date: string; result: DailyResult }[] = [];
  const server = await dailyRankBackend();
  for (const [date, rec] of closedUnpaid(deps.get(), now).sort()) {
    const result = await server.result(rec.lang, date);
    let paid: DailyResult | undefined;
    if (result?.coins) coinSource("ranking_diario");
    deps.update((p) => {
      const out = payDailyResult(p, date, result, now);
      paid = out.result;
      return out.player;
    });
    if (paid) {
      fresh.push({ date, result: paid });
      track("daily_rank_result_seen", {
        rank: paid.rank,
        size: paid.size,
        coins: paid.coins,
        no_play: paid.noPlay ? 1 : 0,
      });
    }
  }
  return fresh;
}

/**
 * Servidor em memória com as mesmas regras das Functions (para os testes): `as(uid)` é um
 * aparelho; `close(idioma, data, ligados)` faz o fechamento do dia.
 */
export function memoryDailyRank(clock: () => number = Date.now) {
  const runs = new Map<string, { startedAt: number; done?: number }>();
  const days = new Map<string, Map<string, DailyRankEntry>>();
  const closed = new Set<string>();
  const results = new Map<string, DailyResult>();
  const dayOf = (lang: string, date: string) => {
    const key = `${lang}/${date}`;
    if (!days.has(key)) days.set(key, new Map());
    return days.get(key)!;
  };
  const sorted = (lang: string, date: string) =>
    rankDay([...dayOf(lang, date).values()]);
  const as = (uid: string): DailyRankBackend => ({
    uid: async () => uid,
    async start(lang, date) {
      if (!dateOpen(lang, date, clock())) return { ranked: false };
      const key = `${lang}/${date}/${uid}`;
      if (!runs.has(key)) runs.set(key, { startedAt: clock() });
      return { ranked: !runs.get(key)!.done };
    },
    async finish(lang, date, input) {
      const now = clock();
      const key = `${lang}/${date}/${uid}`;
      const run = runs.get(key);
      const problem = finishProblem({
        lang,
        date,
        score: input.score,
        run,
        closed: closed.has(`${lang}/${date}`),
        now,
      });
      if (problem) throw new DailyRankRefused(problem);
      run!.done = now;
      const row: DailyRankEntry = {
        uid,
        ...rowLooks(input),
        score: input.score,
        ms: now - run!.startedAt,
        at: now,
      };
      dayOf(lang, date).set(uid, row);
      return {
        rank: rankOf(row, sorted(lang, date)),
        size: dayOf(lang, date).size,
      };
    },
    async top(lang, date, n) {
      return sorted(lang, date).slice(0, n);
    },
    async atLeast(lang, date, score) {
      return sorted(lang, date).filter((r) => r.score >= score);
    },
    async count(lang, date) {
      return dayOf(lang, date).size;
    },
    async result(lang, date) {
      return results.get(`${lang}/${date}/${uid}`) ?? null;
    },
  });
  return {
    as,
    close(lang: string, date: string, linked: string[] = []) {
      closed.add(`${lang}/${date}`);
      for (const { uid, ...r } of closeDay(
        [...dayOf(lang, date).values()],
        new Set(linked),
      ))
        results.set(`${lang}/${date}/${uid}`, r);
    },
  };
}
