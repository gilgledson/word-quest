/**
 * Regras puras do ranking do desafio diário (sem Firebase): o dia aberto de cada idioma, quando ele
 * fecha, o teto de pontos, a conferência do fim da partida, a classificação e o prêmio do pódio.
 * Usadas pelas Functions (index.js) e pelo app (src/game/dailyRank.ts); testadas em
 * src/tests/ranking-diario.test.ts. Aprovado pelo dono em 15/12/2026.
 *
 * Banco:
 *   dailyRun/{idioma}/{data}/{uid}          { startedAt, done? }  (só o servidor lê e escreve)
 *   dailyRank/{idioma}/{data}/{uid}         { name, avatar, frame?, plus?, score, ms, at }
 *   dailyRankCount/{idioma}/{data}          quantos entraram no ranking do dia
 *   dailyRankClosed/{idioma}/{data}         true depois do fechamento
 *   dailyRankResult/{idioma}/{data}/{uid}   { rank, size, score, coins, noPlay? } (só o dono lê)
 *   dailyRankAudit/{idioma}/{data}          o pódio, para o dono conferir (só o servidor)
 */

/** Moedas do 1º, 2º e 3º lugar do dia (com pontos acima de 0 e o Play Games conectado). */
export const DAILY_PRIZES = [60, 40, 20];
/** Idiomas do jogo: cada um tem o seu ranking (as grades e o fuso são do idioma). */
export const DAILY_LANGS = ["pt", "en", "es", "fr"];
/** Idioma válido (um desconhecido vira português). */
export const dailyLangOf = (lang) => (DAILY_LANGS.includes(lang) ? lang : "pt");
/** Partida mais curta aceita (do início registrado no servidor ao fim). */
export const MIN_MATCH_MS = 45_000;
/**
 * Teto de pontos de uma partida. Cada casa rende no máximo 5: 1 pela letra, até +2 da casa 3×
 * letra e +1 por palavra fechada que passa por ela (no máximo duas, horizontal e vertical). As
 * grades do diário têm até 8×8 casas.
 */
export const DAILY_SCORE_CAP = 5 * 8 * 8;
/** Linhas mostradas na lista do ranking. */
export const DAILY_TOP = 50;
/** Dias que os resultados ficam guardados para o app pagar o prêmio. */
export const DAILY_KEEP_DAYS = 8;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Data UTC ("AAAA-MM-DD") do instante `ms`. */
export const utcDate = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Data de Brasília do instante `ms` (sem horário de verão desde 2019: UTC−3). */
export const brDate = (ms) => utcDate(ms - 3 * HOUR_MS);
/** Data válida ("AAAA-MM-DD" de um dia que existe). */
export const isDate = (date) =>
  typeof date === "string" &&
  DATE_RE.test(date) &&
  utcDate(Date.parse(`${date}T00:00:00Z`)) === date;

/**
 * O desafio da data `date` ainda está em andamento no idioma `lang`. Em português o dia é o de
 * Brasília; em inglês e espanhol é o do aparelho, então vale qualquer fuso de UTC−12 a UTC+14.
 */
export function dateOpen(lang, date, now) {
  if (!isDate(date)) return false;
  if (dailyLangOf(lang) === "pt") return date === brDate(now);
  return (
    date >= utcDate(now - 12 * HOUR_MS) && date <= utcDate(now + 14 * HOUR_MS)
  );
}

/**
 * Quando o ranking da data `date` fecha: em português, à meia-noite de Brasília (03:00 UTC do dia
 * seguinte); em inglês e espanhol, quando o dia acabou no último fuso (12:00 UTC do dia seguinte).
 */
export function closeAt(lang, date) {
  const start = Date.parse(`${date}T00:00:00Z`);
  return start + DAY_MS + (dailyLangOf(lang) === "pt" ? 3 : 12) * HOUR_MS;
}

/** Datas que já podem ser fechadas em `now` (entre as dos últimos 3 dias UTC). */
export const datesToClose = (lang, now) =>
  [3, 2, 1]
    .map((d) => utcDate(now - d * DAY_MS))
    .filter((date) => closeAt(lang, date) <= now);

/** Data que sai do banco no fechamento de `now` (os resultados ficam DAILY_KEEP_DAYS dias). */
export const staleDates = (now) =>
  [1, 2, 3].map((d) => utcDate(now - (DAILY_KEEP_DAYS + d) * DAY_MS));

/** Pontos válidos: inteiro de 0 ao teto. */
export const validScore = (score) =>
  Number.isInteger(score) && score >= 0 && score <= DAILY_SCORE_CAP;

/**
 * Motivo para recusar o fim da partida, ou `undefined` se ele entra no ranking.
 * `run` é o que está em `dailyRun/{idioma}/{data}/{uid}` (o início que o servidor registrou).
 */
export function finishProblem({ lang, date, score, run, closed, now }) {
  if (!dateOpen(lang, date, now) || closed) return "closed";
  if (!run?.startedAt) return "not_started";
  if (run.done) return "already";
  if (!validScore(score)) return "score";
  if (now - run.startedAt < MIN_MATCH_MS) return "too_fast";
  return undefined;
}

/**
 * Passo da transação que marca a partida como terminada em `dailyRun`. O Realtime Database chama
 * a transação primeiro com o valor do cache local, que numa Function recém-iniciada é `null`
 * mesmo com o início gravado: devolver `undefined` aí cancelava a transação e o fim virava
 * "already". Com `null`, o servidor recusa a escrita (o valor de verdade é outro) e chama de
 * novo com o valor real. `undefined` (cancelar) só com o valor real sem início ou já terminado.
 */
export function markRunDone(cur, now) {
  if (cur === null || cur === undefined) return null;
  if (!cur.startedAt || cur.done) return undefined;
  return { ...cur, done: now };
}

/** Nome, avatar, moldura e selo Plus como vão para a linha do ranking (texto limitado). */
export function rowLooks(data) {
  const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  return {
    name: text(data?.name, 30).trim() || "?",
    avatar: text(data?.avatar, 40) || "jogador",
    ...(text(data?.frame, 40) ? { frame: text(data.frame, 40) } : {}),
    ...(data?.plus === true ? { plus: true } : {}),
  };
}

/**
 * Ordem do ranking: mais pontos primeiro; no empate, a partida mais curta (`ms`, medido pelo
 * servidor); depois quem terminou antes (`at`); por fim o uid, para a ordem ser sempre a mesma.
 */
export function compareRows(a, b) {
  return (
    b.score - a.score ||
    (a.ms ?? Infinity) - (b.ms ?? Infinity) ||
    (a.at ?? Infinity) - (b.at ?? Infinity) ||
    (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0)
  );
}
export const rankDay = (rows) => [...rows].sort(compareRows);

/** Posição (1 = primeiro) de `mine` entre `rows` (as linhas que podem estar à frente dele). */
export const rankOf = (mine, rows) =>
  1 + rows.filter((r) => r.uid !== mine.uid && compareRows(r, mine) < 0).length;

/** Linhas do banco (`dailyRank/{idioma}/{data}`) como lista com uid. */
export const rowsOf = (day) =>
  Object.entries(day ?? {}).map(([uid, r]) => ({
    uid,
    score: validScore(r?.score) ? r.score : 0,
    ms: typeof r?.ms === "number" ? r.ms : undefined,
    at: typeof r?.at === "number" ? r.at : undefined,
  }));

/** Moedas do lugar `rank` (só o pódio com pontos e Play Games conectado). */
export const prizeOf = (rank, score, linked) =>
  score > 0 && linked ? (DAILY_PRIZES[rank - 1] ?? 0) : 0;

/** Quem fica no pódio do dia (os 3 primeiros com pontos). */
export const podiumOf = (ranked) =>
  ranked.slice(0, DAILY_PRIZES.length).filter((r) => r.score > 0);

/**
 * Resultados do fechamento do dia: posição, tamanho do ranking, pontos e moedas de cada jogador.
 * `linked` diz quem do pódio tem o Play Games conectado (quem não tem fica com `noPlay` e sem
 * moedas: o lugar dele no ranking não muda).
 */
export function closeDay(rows, linked) {
  const ranked = rankDay(rows);
  const size = ranked.length;
  return ranked.map((r, i) => {
    const rank = i + 1;
    const podium = rank <= DAILY_PRIZES.length && r.score > 0;
    const isLinked = linked.has(r.uid);
    return {
      uid: r.uid,
      rank,
      size,
      score: r.score,
      coins: prizeOf(rank, r.score, isLinked),
      ...(podium && !isLinked ? { noPlay: true } : {}),
    };
  });
}
