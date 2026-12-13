/**
 * Trilha do Construtor de Palavras na Aventura: 5 fases por mundo, nos MESMOS mundos (cenários,
 * personagens) da trilha de Palavras Cruzadas, mas com progresso, estrelas e baús próprios.
 * A fonte da verdade dos mundos é o catálogo em uso (`maps`): nada é renomeado nem removido.
 * Cada fase pode ser ajustada aqui (tabuleiro, peças, dificuldade, casas especiais).
 */
import { maps, type WorldMapInfo } from "../../data/catalog";
import { OPPONENT_BY_LEVEL } from "../opponents";
import { BUILDER_REWARDS, makeConfig } from "./config";
import type {
  BotLevel,
  BuilderConfig,
  BuilderLang,
  PremiumDensity,
} from "./types";

export interface BuilderLevelSpec {
  boardSize: number;
  totalTiles: number;
  difficulty: BotLevel;
  premiums: PremiumDensity;
  connectHints: boolean;
}
export interface BuilderLevel extends BuilderLevelSpec {
  /** "c:<mundo>:<n>" (não colide com os ids das fases de palavras cruzadas). */
  id: string;
  world: string;
  /** 1..5 dentro do mundo. */
  step: number;
  /** Número global na trilha (1..50). */
  number: number;
  /** Rival da fase: o mesmo personagem da fase de palavras cruzadas de mesmo número. */
  opponent: string | undefined;
}

const L = (
  boardSize: number,
  tiles: number[],
  difficulty: BotLevel[],
  premiums: PremiumDensity = "classic",
  connectHints = false,
): BuilderLevelSpec[] =>
  tiles.map((totalTiles, i) => ({
    boardSize,
    totalTiles,
    difficulty: difficulty[Math.min(i, difficulty.length - 1)],
    premiums,
    connectHints,
  }));

/** Progressão por mundo (na ordem do mapa). Partidas curtas no começo. */
export const BUILDER_TRACK: BuilderLevelSpec[][] = [
  // só 7×7 e 9×9 (casas grandes); a dificuldade cresce pelo rival e pelas peças
  L(7, [24, 26, 28, 30, 30], ["iniciante"], "light", true),
  L(9, [36, 38, 40, 40, 40], ["iniciante", "facil"], "light", true),
  L(
    9,
    [42, 44, 45, 45, 45],
    ["facil", "facil", "facil", "intermediario"],
    "classic",
    true,
  ),
  L(9, [46, 48, 50, 50, 50], ["facil", "intermediario"]),
  L(9, [50, 52, 54, 54, 55], ["intermediario"]),
  L(9, [55, 56, 58, 58, 58], ["intermediario", "intermediario", "dificil"]),
  L(9, [58, 60, 60, 60, 60], ["dificil"]),
  L(9, [60, 62, 62, 63, 63], ["dificil"]),
  L(9, [63, 64, 64, 65, 66], ["dificil", "dificil", "especialista"]),
  L(9, [64, 66, 66, 68, 68], ["especialista"]),
];

export const builderLevelId = (world: string, step: number) =>
  `c:${world}:${step}`;

/** Todas as fases da trilha, nos mundos do catálogo em uso. */
export function builderLevels(
  worldList: WorldMapInfo[] = maps,
): BuilderLevel[] {
  return worldList.flatMap((w, wi) =>
    (BUILDER_TRACK[wi] ?? BUILDER_TRACK[BUILDER_TRACK.length - 1]).map(
      (spec, i) => {
        const number = wi * 5 + i + 1;
        return {
          ...spec,
          id: builderLevelId(w.id, i + 1),
          world: w.id,
          step: i + 1,
          number,
          opponent: OPPONENT_BY_LEVEL[number],
        };
      },
    ),
  );
}

export const builderLevelById = (id: string) =>
  builderLevels().find((l) => l.id === id);

export function levelConfig(
  level: BuilderLevel,
  lang: BuilderLang,
): BuilderConfig {
  return makeConfig("normal", {
    lang,
    boardSize: level.boardSize,
    totalTiles: level.totalTiles,
    difficulty: level.difficulty,
    premiums: level.premiums,
    connectHints: level.connectHints,
    turnSeconds: null,
  });
}

/** Fase aberta: a 1ª sempre; as outras, se a anterior da MESMA trilha foi vencida. */
export function isBuilderUnlocked(
  level: BuilderLevel,
  stars: Record<string, number>,
  all = builderLevels(),
) {
  if (level.number === 1) return true;
  const prev = all.find((l) => l.number === level.number - 1);
  return !!prev && (stars[prev.id] ?? 0) > 0;
}

/** Estrelas de uma vitória pela margem de pontos. */
export function builderStars(
  mine: number,
  rival: number,
  won: boolean,
): number {
  if (!won) return 0;
  const { three, two } = BUILDER_REWARDS.offline.stars;
  if (mine >= rival * three) return 3;
  if (mine >= rival * two) return 2;
  return 1;
}

/** Baús da trilha do Construtor: um a cada `chestEvery` fases vencidas. */
export const builderChestsEarned = (stars: Record<string, number> = {}) =>
  Math.floor(
    Object.values(stars).filter((n) => n > 0).length /
      BUILDER_REWARDS.chestEvery,
  );

export type TrackStep = {
  level: BuilderLevel;
  state: "done" | "current" | "pending";
};
/** Onde o jogador está na trilha do Construtor (o mundo da 1ª fase ainda não vencida). */
export function builderProgress(stars: Record<string, number> = {}) {
  const all = builderLevels();
  const next = all.find((l) => !stars[l.id]);
  const worldId = (next ?? all.at(-1))?.world;
  const world = maps.find((m) => m.id === worldId) ?? maps[0];
  const steps: TrackStep[] = all
    .filter((l) => l.world === world?.id)
    .map((level) => ({
      level,
      state: stars[level.id]
        ? "done"
        : level.id === next?.id
          ? "current"
          : "pending",
    }));
  return {
    world,
    number: maps.indexOf(world) + 1,
    steps,
    next,
    wins: all.filter((l) => stars[l.id]).length,
    total: all.length,
  };
}
