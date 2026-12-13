import {
  duelCoins,
  duelStars,
  economy,
  positions,
  type PuzzleEngine,
  type PuzzleWord,
  type Session,
} from "../../game/crossword-engine";
import {
  HISTORY_MAX,
  type GameRecord,
  type Player,
} from "../../services/repository";
import { addLeagueXp, xpFor } from "../../game/league";
import { applyTowerResult } from "../../game/tower";
import { boostDuel, isPlus } from "../../game/premium";
import {
  bookDay,
  bookMode,
  bookSource,
  recordBookWords,
  refreshEarned,
} from "../../game/book";
import { bookCatalog } from "../../game/bookCatalog";
import { lang as currentLang, type Lang } from "../../i18n";
import { levels } from "../../data/catalog";
import { reportError } from "../../services/telemetry";

interface Context {
  engine: PuzzleEngine;
  puzzleId: string;
  sessionKey: string;
  daily: boolean;
  casual: boolean;
  /** Duelo ao vivo: a derrota não tira moedas (ver `duelCoins`). */
  online?: boolean;
  date: string;
  /** Instante da jogada (ms), para a semana da liga; padrão: agora. */
  now?: number;
  /** Andar da Torre das Palavras (a partida é da torre): vencer sobe o andar. */
  towerFloor?: number;
  /** Idioma da partida (Grande Livro); padrão: o idioma atual. */
  lang?: Lang;
}
/**
 * Grava a sessão no jogador, cobra `cost` moedas e, quando a grade acaba pela primeira vez,
 * paga a recompensa do duelo (uma vez por fase e nível) e libera a próxima fase. O que a jogada
 * rendeu (palavras, vitória, estrelas, diário) também soma XP na liga da semana.
 */
export function settleSession(
  p: Player,
  next: Session,
  cost: number,
  {
    engine,
    puzzleId,
    sessionKey,
    daily,
    casual,
    online,
    date,
    now,
    towerFloor,
    lang,
  }: Context,
): Player {
  const settled = { ...next };
  if (p.coins < cost) return p;
  let coins = p.coins - cost;
  let stars = p.stars;
  let days = p.daily;
  let duels = p.duels;
  let history = p.history ?? [];
  let cleanWins = p.cleanWins ?? 0;
  let tower = p.tower;
  let paidWins = p.paidWins;
  const closed = closedByPlayer(p, next, engine, sessionKey);
  const wordsFound = discover(p, closed, puzzleId);
  if (engine.complete(settled) && !settled.claimed) {
    const { p: mine, ai } = settled.scores;
    const result = (
      mine > ai ? "win" : mine === ai ? "draw" : "loss"
    ) as GameRecord["result"];
    if (daily) {
      // Desafio do dia: só a vitória conta, uma vez por dia.
      if (result === "win" && !days.includes(date)) {
        coins += economy.daily;
        settled.paid = economy.daily;
        days = [...days, date];
      }
    } else if (!(sessionKey in duels)) {
      const winsToday = paidWins?.date === date ? paidWins.count : 0;
      // Plus: +50% nas moedas de vitória e empate (perder continua sem pagar).
      const pay = boostDuel(
        duelCoins(result, online, winsToday),
        isPlus(p, now ?? Date.now()),
      );
      coins = Math.max(0, coins + pay);
      settled.paid = pay;
      duels = { ...duels, [sessionKey]: result };
      if (result === "win") paidWins = { date, count: winsToday + 1 };
    }
    // Vencer o oponente conclui a fase e libera a próxima (o modo casual não tem progresso).
    if (result === "win" && !daily && !casual)
      stars = {
        ...stars,
        [puzzleId]: Math.max(stars[puzzleId] ?? 0, duelStars(settled.scores)),
      };
    // Torre: vencer o andar atual sobe um andar (e paga o baú dos múltiplos de 5); perder conta
    // mais uma tentativa no mesmo andar.
    if (towerFloor !== undefined) {
      const r = applyTowerResult(tower, towerFloor, result);
      tower = r.tower;
      coins += r.chest;
    }
    // Partidas começadas antes deste contador não têm `misses` e não contam como limpas.
    if (result === "win" && settled.misses === 0) cleanWins++;
    history = [
      {
        puzzleId,
        opponent: settled.versus.opponent,
        result,
        p: mine,
        ai,
        date,
      },
      ...history,
    ].slice(0, HISTORY_MAX);
    settled.claimed = true;
  }
  const after: Player = {
    ...p,
    coins,
    stars,
    daily: days,
    duels,
    history,
    cleanWins,
    ...(tower ? { tower } : {}),
    ...(paidWins ? { paidWins } : {}),
    wordsFound,
    sessions: { ...p.sessions, [sessionKey]: settled },
  };
  const book = writeBook(p, closed, {
    daily,
    casual,
    online,
    towerFloor,
    puzzleId,
    date,
    lang: lang ?? currentLang(),
  });
  return addLeagueXp(
    book === p.book ? after : { ...after, book },
    xpFor(p, after, { online }),
    now,
  );
}

/**
 * Grande Livro: registra as palavras que o jogador fechou nesta jogada, se o modo estiver na
 * lista branca (Aventura, Diário, Torre). Qualquer erro fica só no livro: devolve o livro de antes
 * e a partida segue com moedas, estrelas e progresso normais.
 */
function writeBook(
  p: Player,
  closed: PuzzleWord[],
  c: {
    daily: boolean;
    casual: boolean;
    online?: boolean;
    towerFloor?: number;
    puzzleId: string;
    date: string;
    lang: Lang;
  },
) {
  try {
    if (!closed.length) return p.book;
    const mode = bookMode({
      ...c,
      adventure: levels.some((l) => l.id === c.puzzleId),
    });
    if (!mode) return p.book;
    const { book, added } = recordBookWords(
      p.book,
      c.lang,
      closed.map((w) => w.answer),
      bookSource(mode, c.puzzleId, c.towerFloor),
      bookDay(c.date),
    );
    return added.length ? refreshEarned(book, bookCatalog(c.lang)) : p.book;
  } catch (error) {
    reportError(error);
    return p.book;
  }
}
/** Palavras que o jogador fechou nesta jogada: ao menos uma casa nova dela é dele. */
function closedByPlayer(
  p: Player,
  next: Session,
  engine: PuzzleEngine,
  sessionKey: string,
): PuzzleWord[] {
  const before = p.sessions[sessionKey];
  const solvedBefore = new Set(
    before ? engine.solved(before).map((w) => w.id) : [],
  );
  const fresh = new Set(
    next.locked.filter(
      (k) => !before?.locked.includes(k) && next.owners[k] === "p",
    ),
  );
  return engine
    .solved(next)
    .filter(
      (w) =>
        !solvedBefore.has(w.id) && positions(w).some((c) => fresh.has(c.key)),
    );
}
/** Das palavras fechadas, as ainda não descobertas naquela fase: refazer a fase não conta de novo. */
function discover(p: Player, closed: PuzzleWord[], puzzleId: string) {
  const found = p.wordsFound ?? {};
  const known = new Set(found[puzzleId] ?? []);
  const added = closed.map((w) => w.id).filter((id) => !known.has(id));
  return added.length ? { ...found, [puzzleId]: [...known, ...added] } : found;
}
