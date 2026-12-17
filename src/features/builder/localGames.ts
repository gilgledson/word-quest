/**
 * Partidas offline do Construtor (Aventura, Casual, solo, tutorial e a busca online que caiu para
 * bot): criação, chave e o pagamento do resultado, uma vez só.
 */
import {
  builderLevelById,
  builderStars,
  levelConfig,
} from "../../game/builder/adventure";
import { BUILDER_REWARDS, makeConfig } from "../../game/builder/config";
import { createGame } from "../../game/builder/game";
import {
  addToStats,
  keepGames,
  type BuilderKind,
  type LocalBuilderGame,
} from "../../game/builder/progress";
import type {
  BuilderConfig,
  BuilderLang,
  BuilderState,
  PresetId,
} from "../../game/builder/types";
import type { Player } from "../../services/repository";

export const randomSeed = () => {
  const a = new Uint32Array(4);
  crypto.getRandomValues(a);
  return [...a].map((n) => n.toString(16).padStart(8, "0")).join("");
};

export const gamePath = (key: string) =>
  `/construtor/${encodeURIComponent(key)}`;
export const adventureKey = (levelId: string) => `adv:${levelId}`;

/** Cria (sem guardar) a partida de uma chave conhecida; casual/solo vêm prontas do formulário. */
export function newGameFor(
  key: string,
  lang: BuilderLang,
  dictVersion: string,
  seed = randomSeed(),
): LocalBuilderGame | null {
  if (key.startsWith("adv:")) {
    const level = builderLevelById(key.slice(4));
    if (!level) return null;
    return {
      kind: "adventure",
      levelId: level.id,
      opponent: level.opponent,
      me: 0,
      createdAt: Date.now(),
      state: createGame(levelConfig(level, lang), seed, dictVersion),
    };
  }
  return null;
}

export function customGame(
  kind: Extract<BuilderKind, "casual" | "solo" | "online-bot">,
  config: BuilderConfig,
  dictVersion: string,
  opts: { opponent?: string; preset?: PresetId } = {},
): LocalBuilderGame {
  return {
    kind,
    me: 0,
    opponent: opts.opponent,
    preset: opts.preset,
    createdAt: Date.now(),
    state: createGame(config, randomSeed(), dictVersion),
  };
}

export const casualConfig = (
  lang: BuilderLang,
  o: {
    solo: boolean;
    preset: PresetId;
    boardSize: number;
    totalTiles: number;
    difficulty: BuilderConfig["difficulty"];
    timer: boolean;
  },
) =>
  makeConfig(o.preset, {
    lang,
    players: o.solo ? 1 : 2,
    boardSize: o.boardSize,
    totalTiles: o.totalTiles,
    difficulty: o.difficulty,
    turnSeconds: o.timer ? 60 : null,
  });

export type Outcome = "win" | "draw" | "loss" | "solo";
export const outcomeOf = (s: BuilderState, me: number): Outcome =>
  s.config.players === 1
    ? "solo"
    : s.winner === -1
      ? "draw"
      : s.winner === me
        ? "win"
        : "loss";

export interface Settlement {
  coins: number;
  stars: number;
  record: boolean;
}

/** O que a partida paga (offline: moedas modestas, estrelas na Aventura, nada de XP de liga). */
export function settlementOf(
  game: LocalBuilderGame,
  player: Player,
): Settlement {
  const s = game.state;
  const out = outcomeOf(s, game.me);
  if (out === "solo")
    return {
      coins: 0,
      stars: 0,
      record: s.scores[0] > (player.builderStats?.bestScore ?? 0),
    };
  if (game.kind === "tutorial") return { coins: 0, stars: 0, record: false };
  const coins = BUILDER_REWARDS.offline.coins[out];
  const stars =
    game.kind === "adventure"
      ? builderStars(s.scores[game.me], s.scores[1 - game.me], out === "win")
      : 0;
  // a revanche de uma fase já vencida não paga moedas de novo
  const replay =
    game.kind === "adventure" &&
    (player.builderStars?.[game.levelId!] ?? 0) > 0;
  return { coins: replay ? 0 : coins, stars, record: false };
}

/** Aplica o resultado no jogador uma vez só (marca `settled` no mesmo update). */
export function settleGame(player: Player, key: string): Player {
  const game = player.builderGames?.[key];
  if (!game || game.settled || game.state.status !== "finished") return player;
  const pay = settlementOf(game, player);
  const builderStars = { ...player.builderStars };
  if (game.kind === "adventure" && game.levelId && pay.stars > 0)
    builderStars[game.levelId] = Math.max(
      builderStars[game.levelId] ?? 0,
      pay.stars,
    );
  return {
    ...player,
    coins: player.coins + pay.coins,
    builderStars,
    builderStats:
      game.kind === "tutorial"
        ? player.builderStats
        : addToStats(player.builderStats, game.state, game.me),
    builderTutorialDone: player.builderTutorialDone || game.kind === "tutorial",
    builderGames: { ...player.builderGames, [key]: { ...game, settled: true } },
  };
}

export function saveGame(
  player: Player,
  key: string,
  game: LocalBuilderGame,
): Player {
  return {
    ...player,
    builderGames: keepGames({ ...player.builderGames, [key]: game }),
  };
}
