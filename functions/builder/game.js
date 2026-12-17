// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/game.ts. Não edite.
/**
 * Construtor de Palavras: o motor da partida como funções puras. Cada ação recebe o estado e devolve
 * um estado novo (ou um erro, sem mudar nada). O mesmo código roda offline e na Cloud Function.
 */
import { cellKey, center, emptyBoard } from "./board.js";
import { endSummary, structuralEnd } from "./endgame.js";
import { validateConfig } from "./config.js";
import { seeded, shuffled } from "./rng.js";
import {
  createTiles,
  draw,
  isVowel,
  playableRack,
  sumPoints,
} from "./tiles.js";

import { analyzeMove,                   } from "./words.js";

export class ConfigError extends Error {
  problems          ;
  constructor(problems          ) {
    super(`Configuração inválida: ${problems.join(", ")}`);
    this.problems = problems;
  }
}

const emptyStats = ()              => ({
  words: 0,
  longestWord: "",
  bestMove: 0,
  bestWord: null,
});

/** Tentativas de trocar uma mão inicial sem vogal ou sem consoante (devolvendo ao saco). */
const DEAL_RETRIES = 6;

function dealRack(
  state                                       ,
  bag        ,
  n        ,
  salt        ,
)                                {
  let { drawn, bag: rest } = draw(bag, n);
  for (
    let i = 0;
    i < DEAL_RETRIES &&
    !playableRack(state.config.lang, drawn) &&
    rest.length >= n;
    i++
  ) {
    // devolve as peças e sorteia de novo: o total não muda, nenhuma peça é criada
    const pool = shuffled(
      [...rest, ...drawn],
      seeded(state.seed, `${salt}:${i}`),
    );
    ({ drawn, bag: rest } = draw(pool, n));
  }
  return { rack: drawn, bag: rest };
}

/** Começa uma partida: uma vogal no centro e as mãos distribuídas, tudo a partir da semente. */
export function createGame(
  config               ,
  seed        ,
  dictVersion = "",
)               {
  const problems = validateConfig(config);
  if (problems.length) throw new ConfigError(problems);
  let bag = createTiles(config.lang, config.totalTiles, seed);
  const board = emptyBoard(config.boardSize, config.premiums);
  const vowelAt = bag.findIndex((t) => isVowel(config.lang, t.letter));
  const [first] = bag.splice(vowelAt >= 0 ? vowelAt : 0, 1);
  const mid = center(config.boardSize);
  board.tiles[cellKey(mid, mid)] = first;
  const base = { config, seed };
  const racks           = [];
  for (let p = 0; p < config.players; p++) {
    const dealt = dealRack(base, bag, config.rackSize, `deal:${p}`);
    racks.push(dealt.rack);
    bag = dealt.bag;
  }
  return {
    config,
    board,
    bag,
    racks,
    scores: racks.map(() => 0),
    stats: racks.map(emptyStats),
    turn: 0,
    turnNumber: 1,
    rev: 0,
    scorelessTurns: 0,
    finalPhase: bag.length === 0,
    finalTurnsLeft: null,
    status: "playing",
    winner: null,
    endReason: null,
    lastMove: null,
    seed,
    shuffles: 0,
    dictVersion,
  };
}

/**
 * Opções do fim antecipado (endgame.ts):
 * - `dict`: liga a prova estrutural (tabuleiro bloqueado), barata, a cada ação;
 * - `nobodyCanPlay`: busca de jogadas com as mãos e as letras que sobram (cara). Só o servidor
 *   (online) ou o Worker (offline, depois da ação) chamam; devolve true só quando é COMPROVADO.
 */

const clone = (s              )               => ({
  ...s,
  board: { ...s.board, tiles: { ...s.board.tiles } },
  bag: [...s.bag],
  racks: s.racks.map((r) => [...r]),
  scores: [...s.scores],
  stats: s.stats.map((x) => ({ ...x })),
});

function guard(state              , player        )                   {
  if (state.status !== "playing") return "finished";
  if (player !== state.turn) return "not_your_turn";
  return null;
}

/** Fim da partida: compara os pontos (desconto da mão só se o config pedir). */
function finish(
  s              ,
  reason           ,
  loser         ,
)               {
  s.status = "finished";
  s.endReason = reason;
  if (s.config.rackPenalty && reason !== "resign" && reason !== "timeout")
    s.racks.forEach(
      (r, i) => (s.scores[i] = Math.max(0, s.scores[i] - sumPoints(r))),
    );
  s.summary = endSummary(s);
  if (s.config.players === 1) s.winner = -1;
  else if (loser !== undefined) s.winner = 1 - loser;
  else {
    const [a, b] = s.scores;
    s.winner = a === b ? -1 : a > b ? 0 : 1;
  }
  return s;
}

/** Depois de cada ação: fase final, regras de fim e passa a vez. */
function settle(s              , opts            )               {
  const c = s.config;
  s.rev++;
  if (s.finalTurnsLeft !== null) s.finalTurnsLeft--;
  if (!s.finalPhase && s.bag.length === 0) {
    s.finalPhase = true;
    if (c.endCondition === "bag_empty") return finish(s, "bag");
    if (c.endCondition === "bag_empty_final_round")
      s.finalTurnsLeft = c.players;
  }
  if (
    s.finalPhase &&
    c.endCondition === "bag_empty_and_rack_empty" &&
    s.racks.some((r) => r.length === 0)
  )
    return finish(s, "bag");
  if (s.finalTurnsLeft !== null && s.finalTurnsLeft <= 0)
    return finish(s, "bag");
  const structural = structuralEnd(s.board, opts.dict ?? null);
  if (structural) return finish(s, structural);
  if (opts.nobodyCanPlay?.(s)) return finish(s, "no_moves");
  if (s.scorelessTurns >= c.maxScorelessTurns) return finish(s, "scoreless");
  s.turn = (s.turn + 1) % c.players;
  s.turnNumber++;
  return s;
}

/** Só confere a jogada (prévia na tela), sem mudar nada. */
export function previewPlay(
  state                              ,
  rack        ,
  placements             ,
  dict                      ,
)               {
  return analyzeMove(state.board, rack, placements, dict, state.config);
}

/** Confirma uma jogada. Se qualquer palavra for inválida, nada muda (peças, pontos, casas e turno). */
export function play(
  state              ,
  player        ,
  placements             ,
  dict               ,
  opts             = {},
)               {
  const g = guard(state, player);
  if (g) return { ok: false, error: g };
  const analysis = analyzeMove(
    state.board,
    state.racks[player],
    placements,
    dict,
    state.config,
  );
  if (analysis.error) return { ok: false, error: analysis.error, analysis };
  const s = clone(state);
  const used = new Set(placements.map((p) => p.tileId));
  const rack = s.racks[player];
  for (const p of placements)
    s.board.tiles[cellKey(p.row, p.col)] = {
      ...rack.find((t) => t.id === p.tileId) ,
      by: player,
    };
  const kept = rack.filter((t) => !used.has(t.id));
  const need = s.config.rackSize - kept.length;
  let { drawn, bag } = draw(s.bag, need);
  // reposição que deixaria a mão sem vogal/consoante: as peças voltam ao saco e o sorteio se repete
  // (sempre com as mesmas peças da partida; nada é criado)
  for (
    let i = 0;
    i < DEAL_RETRIES &&
    drawn.length &&
    bag.length >= need &&
    !playableRack(s.config.lang, [...kept, ...drawn]);
    i++
  )
    ({ drawn, bag } = draw(
      shuffled([...bag, ...drawn], seeded(s.seed, `refill:${s.rev}:${i}`)),
      need,
    ));
  s.racks[player] = [...kept, ...drawn];
  s.bag = bag;
  s.scores[player] += analysis.score;
  const st = s.stats[player];
  st.words += analysis.words.length;
  for (const w of analysis.words) {
    if (w.text.length > st.longestWord.length) st.longestWord = w.text;
    if (!st.bestWord || w.score > st.bestWord.score)
      st.bestWord = { text: w.text, score: w.score };
  }
  st.bestMove = Math.max(st.bestMove, analysis.score);
  s.scorelessTurns = 0;
  s.lastMove = {
    player,
    kind: "play",
    cells: analysis.cells,
    words: analysis.words.map((w) => ({ text: w.text, score: w.score })),
    score: analysis.score,
    ...(analysis.combo ? { combo: analysis.combo } : {}),
  };
  return { ok: true, state: settle(s, opts), analysis };
}

/** Passar a vez: não gasta letras; conta como turno sem pontuar. */
export function pass(
  state              ,
  player        ,
  opts             = {},
)               {
  const g = guard(state, player);
  if (g) return { ok: false, error: g };
  const s = clone(state);
  s.scorelessTurns++;
  s.scorelessTotal = (s.scorelessTotal ?? 0) + 1;
  s.lastMove = { player, kind: "pass", score: 0 };
  return { ok: true, state: settle(s, opts) };
}

/** Dá para trocar `count` peças? Precisa de peças suficientes no saco. */
export const canExchange = (
  state                                                  ,
  count        ,
) => count > 0 && ("bag" in state ? state.bag.length : state.bagCount) >= count;

/**
 * Trocar letras: tira as novas do saco, devolve as antigas e embaralha o saco. Gasta o turno e não
 * muda o total de peças.
 */
export function exchange(
  state              ,
  player        ,
  tileIds          ,
  opts             = {},
)               {
  const g = guard(state, player);
  if (g) return { ok: false, error: g };
  const ids = new Set(tileIds);
  const rack = state.racks[player];
  if (
    !ids.size ||
    ids.size !== tileIds.length ||
    tileIds.some((id) => !rack.some((t) => t.id === id))
  )
    return { ok: false, error: "bad_exchange" };
  if (!canExchange(state, ids.size))
    return { ok: false, error: "bag_too_small" };
  const s = clone(state);
  const { drawn, bag } = draw(s.bag, ids.size);
  const out = rack.filter((t) => ids.has(t.id));
  s.racks[player] = [...rack.filter((t) => !ids.has(t.id)), ...drawn];
  s.shuffles++;
  s.bag = shuffled([...bag, ...out], seeded(s.seed, `shuffle:${s.shuffles}`));
  s.scorelessTurns++;
  s.scorelessTotal = (s.scorelessTotal ?? 0) + 1;
  s.lastMove = { player, kind: "exchange", score: 0, count: ids.size };
  return { ok: true, state: settle(s, opts) };
}

/** Desistir (ou abandonar): o adversário vence. Vale fora da vez. */
export function resign(
  state              ,
  player        ,
  reason                       = "resign",
)               {
  if (state.status !== "playing") return { ok: false, error: "finished" };
  const s = clone(state);
  s.rev++;
  s.lastMove = { player, kind: reason, score: 0 };
  return { ok: true, state: finish(s, reason, player) };
}

/** Tempo do turno esgotado: conta como passar a vez. */
export function timeoutPass(
  state              ,
  player        ,
  opts             = {},
)               {
  return pass(state, player, opts);
}

/**
 * Confere o fim antecipado sem uma ação (ao reabrir a partida, ou quando o Worker/servidor comprovou
 * que ninguém joga). Devolve o estado terminado, ou null se a partida continua.
 */
export function checkEnd(
  state              ,
  opts             = {},
)                      {
  if (state.status !== "playing") return null;
  const structural = structuralEnd(state.board, opts.dict ?? null);
  const noMoves = !structural && opts.nobodyCanPlay?.(state);
  if (!structural && !noMoves) return null;
  const s = clone(state);
  s.rev++;
  return finish(s, structural ?? "no_moves");
}

/** O que todos podem ver (sem saco, mãos e semente). */
export function toPublic(s              )                {
  return {
    config: s.config,
    board: s.board,
    bagCount: s.bag.length,
    rackCounts: s.racks.map((r) => r.length),
    scores: s.scores,
    stats: s.stats,
    turn: s.turn,
    turnNumber: s.turnNumber,
    rev: s.rev,
    scorelessTurns: s.scorelessTurns,
    finalPhase: s.finalPhase,
    finalTurnsLeft: s.finalTurnsLeft,
    status: s.status,
    winner: s.winner,
    endReason: s.endReason,
    lastMove: s.lastMove,
    dictVersion: s.dictVersion,
    totalTiles: s.config.totalTiles,
    ...(s.summary ? { summary: s.summary } : {}),
  };
}

/** Peças em jogo: tabuleiro + mãos + saco. Deve ser sempre igual ao total inicial. */
export function auditTiles(s              )

  {
  const all = [...Object.values(s.board.tiles), ...s.racks.flat(), ...s.bag];
  const seen = new Set        ();
  const duplicates           = [];
  for (const t of all) {
    if (seen.has(t.id)) duplicates.push(t.id);
    seen.add(t.id);
  }
  return {
    ok: all.length === s.config.totalTiles && !duplicates.length,
    count: all.length,
    duplicates,
  };
}

