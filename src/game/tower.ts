/**
 * Torre das Palavras (docs/planos/torre-das-palavras.md): o modo sem fim de quem venceu a Aventura.
 * Cada andar é um duelo; vencer sobe um andar, perder repete o mesmo andar com outra grade (não há
 * volta nem vidas). As grades vêm de um estoque pronto por tamanho (src/data[/<idioma>]/tower.json,
 * scripts/generate-tower.mjs), numa ordem embaralhada própria de cada jogador.
 */
import type { BotLevel, Puzzle } from "./crossword-engine";
import { OPPONENTS, type OpponentProfile } from "./opponents";

export type TowerSize = "6x6" | "7x7" | "8x8";
export type TowerStock = Partial<Record<TowerSize, Puzzle[]>>;

/** O que fica no save: o maior andar vencido, as tentativas no andar atual e a semente da ordem. */
export interface TowerState {
  best: number;
  attempts: number;
  seed: number;
}

export interface FloorSpec {
  size: TowerSize;
  level: BotLevel;
  /** Rodadas do duelo curto; sem valor, a grade inteira. */
  rounds?: number;
  /** Andar de chefe (a cada 10). */
  boss: boolean;
}

/** Prefixo das partidas da torre na rota e no id da grade: `torre-<andar>-<tentativa>`. */
export const TOWER_PREFIX = "torre-";
export const isTower = (id: string | undefined) =>
  !!id?.startsWith(TOWER_PREFIX);
export const towerId = (floor: number, attempt: number) =>
  `${TOWER_PREFIX}${floor}-${attempt}`;
export function parseTowerId(id: string | undefined) {
  const m = /^torre-(\d+)-(\d+)$/.exec(id ?? "");
  if (!m) return undefined;
  const floor = Number(m[1]);
  const attempt = Number(m[2]);
  return floor >= 1 &&
    Number.isSafeInteger(floor) &&
    Number.isSafeInteger(attempt)
    ? { floor, attempt }
    : undefined;
}

/** Torre de quem ainda não subiu nenhum andar (a semente fica fixa depois de criada). */
export const newTower = (
  seed = Math.floor(Math.random() * 2 ** 31),
): TowerState => ({
  best: 0,
  attempts: 0,
  seed,
});
/** O andar que o jogador joga agora. */
export const currentFloor = (t: TowerState | undefined) => (t?.best ?? 0) + 1;

/**
 * Dificuldade por andar. Até o 10, 6×6 em duelo curto contra fácil e médio alternados; até o 25,
 * 6×6 e 7×7 contra o médio; até o 50, 7×7 com a grade inteira contra médio e difícil; depois disso
 * a dificuldade para de subir e só varia o tamanho (o 8×8 a cada três andares).
 */
export function floorSpec(floor: number): FloorSpec {
  const boss = floor % 10 === 0;
  if (floor <= 10)
    return {
      size: "6x6",
      level: boss ? "medio" : floor % 2 ? "facil" : "medio",
      rounds: 10,
      boss,
    };
  if (floor <= 25)
    return {
      size: floor % 2 ? "6x6" : "7x7",
      level: "medio",
      rounds: 12,
      boss,
    };
  if (floor <= 50)
    return {
      size: "7x7",
      level: boss || floor % 2 === 0 ? "dificil" : "medio",
      boss,
    };
  return { size: floor % 3 === 0 ? "8x8" : "7x7", level: "dificil", boss };
}

/** Número pseudoaleatório estável (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const hash = (...parts: (string | number)[]) =>
  parts
    .join(":")
    .split("")
    .reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);
/** Ordem embaralhada de `n` itens para uma semente. */
function shuffled(n: number, seed: number) {
  const order = [...Array(n).keys()];
  const r = rng(seed);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Quantas vagas de grade cada andar reserva no seu tamanho (a primeira e as das novas tentativas). */
const SLOTS = 3;
/** Quantos andares antes deste usam o mesmo tamanho. */
const sameSizeBefore = (floor: number, size: TowerSize) => {
  let n = 0;
  for (let f = 1; f < floor; f++) if (floorSpec(f).size === size) n++;
  return n;
};

/**
 * A grade do andar na tentativa pedida. Cada andar reserva `SLOTS` vagas seguidas na ordem
 * embaralhada do seu tamanho (perder troca de grade sem pegar a do andar seguinte); passando das
 * vagas, a tentativa volta à primeira. Esgotada a ordem, começa outra, embaralhada de novo. Sem
 * grade daquele tamanho no estoque, usa a de outro tamanho.
 */
export function towerGrid(
  stock: TowerStock,
  floor: number,
  attempt: number,
  seed: number,
): Puzzle | undefined {
  const spec = floorSpec(floor);
  const size = (
    stock[spec.size]?.length
      ? spec.size
      : (["7x7", "6x6", "8x8"] as const).find((s) => stock[s]?.length)
  ) as TowerSize | undefined;
  const pool = size ? stock[size] : undefined;
  if (!size || !pool?.length) return undefined;
  const pos = sameSizeBefore(floor, size) * SLOTS + (attempt % SLOTS);
  const cycle = Math.floor(pos / pool.length);
  const order = shuffled(pool.length, hash(seed, size, cycle));
  const grid = pool[order[pos % pool.length]];
  return {
    ...grid,
    id: towerId(floor, attempt),
    number: floor,
    world: "torre",
    difficulty: "torre",
  };
}

/**
 * Rival do andar: nos andares de chefe, um dos chefes do elenco (em rodízio); nos outros, um
 * personagem sorteado do nível do andar. O nível da partida é sempre o da tabela, mesmo que o
 * personagem seja de outro nível (o chefe do andar 10 joga como médio).
 */
export function towerOpponent(
  floor: number,
  attempt: number,
  seed: number,
  cast: OpponentProfile[] = OPPONENTS,
): OpponentProfile | undefined {
  const spec = floorSpec(floor);
  const bosses = cast.filter((o) => o.boss);
  const regular = cast.filter((o) => !o.boss);
  const ofLevel = regular.filter((o) => o.level === spec.level);
  const list =
    spec.boss && bosses.length
      ? bosses
      : ofLevel.length
        ? ofLevel
        : regular.length
          ? regular
          : cast;
  if (!list.length) return undefined;
  const pick = spec.boss
    ? list[(floor / 10 - 1 + hash(seed)) % list.length]
    : list[hash(seed, floor, attempt) % list.length];
  return { ...pick, level: spec.level };
}

/** Baú de moedas ao vencer um andar múltiplo de 5: 40 no 5, mais 10 a cada baú, até 150. */
export const chestCoins = (floor: number) =>
  floor % 5 === 0 ? Math.min(150, 40 + 10 * (floor / 5 - 1)) : 0;

/**
 * Resultado de um duelo da torre: vencer o andar atual sobe um andar (e paga o baú dos múltiplos de
 * 5); perder ou empatar conta mais uma tentativa no mesmo andar. Um andar já vencido (partida
 * reaberta) não muda nada.
 */
export function applyTowerResult(
  t: TowerState | undefined,
  floor: number,
  result: "win" | "draw" | "loss",
): { tower: TowerState; chest: number } {
  const state = t ?? newTower();
  if (floor !== currentFloor(state)) return { tower: state, chest: 0 };
  if (result === "win")
    return {
      tower: { ...state, best: floor, attempts: 0 },
      chest: chestCoins(floor),
    };
  return { tower: { ...state, attempts: state.attempts + 1 }, chest: 0 };
}

/** Une a torre do aparelho com a da nuvem: vale o maior andar (e a semente do aparelho). */
export function mergeTower(
  local: TowerState | undefined,
  cloudBest: number | undefined,
): TowerState | undefined {
  if (!cloudBest || cloudBest <= (local?.best ?? 0)) return local;
  return { ...(local ?? newTower()), best: cloudBest, attempts: 0 };
}

/** A torre abre depois da última fase da Aventura vencida. */
export const towerUnlocked = (
  p: { stars: Record<string, number>; tower?: TowerState },
  lastLevelId: string | undefined,
) => !!p.tower || (!!lastLevelId && !!p.stars[lastLevelId]);
