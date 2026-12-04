import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { levels } from "../data/catalog";
import {
  positions,
  PuzzleEngine,
  type Puzzle,
  type Session,
} from "../game/crossword-engine";
import type { OpponentProfile } from "../game/opponents";
import {
  applyTowerResult,
  chestCoins,
  currentFloor,
  floorSpec,
  mergeTower,
  newTower,
  parseTowerId,
  towerGrid,
  towerId,
  towerOpponent,
  towerUnlocked,
  type TowerStock,
} from "../game/tower";
import { settleSession } from "../features/puzzle/settleSession";
import { mergeCloud, parseCloud, toCloud } from "../game/cloudSave";
import { initialPlayer, type Player } from "../services/repository";
import { finishesForFree } from "./solve";

/** Torre das Palavras (src/game/tower.ts): andares, grades, rivais, baú e o save. */
const player = (patch: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  ...patch,
});
const fakeGrid = (id: string): Puzzle => ({ ...levels[0], id });
const stock: TowerStock = {
  "6x6": Array.from({ length: 40 }, (_, i) => fakeGrid(`a${i}`)),
  "7x7": Array.from({ length: 40 }, (_, i) => fakeGrid(`b${i}`)),
  "8x8": Array.from({ length: 20 }, (_, i) => fakeGrid(`c${i}`)),
};
/** Estoque 6×6 com cada grade marcada (lista de palavras própria) e a posição de uma grade nele. */
const tagged = {
  "6x6": stock["6x6"]!.map((g) => ({ ...g, words: [...g.words] })),
};
const tag = (g: Puzzle | undefined) =>
  String(tagged["6x6"].findIndex((x) => x.words === g?.words));
const cast = [
  { id: "f1", level: "facil" },
  { id: "f2", level: "facil" },
  { id: "m1", level: "medio" },
  { id: "d1", level: "dificil" },
  { id: "chefe1", level: "dificil", boss: true },
  { id: "chefe2", level: "dificil", boss: true },
] as OpponentProfile[];

describe("andares", () => {
  it("a tabela de dificuldade sobe por faixa e para de subir depois do 50", () => {
    expect(floorSpec(1)).toEqual({
      size: "6x6",
      level: "facil",
      rounds: 10,
      boss: false,
    });
    expect(floorSpec(2).level).toBe("medio");
    expect(floorSpec(10)).toMatchObject({ level: "medio", boss: true });
    expect(floorSpec(11)).toMatchObject({ size: "6x6", rounds: 12 });
    expect(floorSpec(12)).toMatchObject({ size: "7x7", level: "medio" });
    expect(floorSpec(27)).toMatchObject({ size: "7x7", level: "medio" });
    expect(floorSpec(27).rounds).toBeUndefined();
    expect(floorSpec(28).level).toBe("dificil");
    expect(floorSpec(51)).toMatchObject({ size: "8x8", level: "dificil" });
    expect(floorSpec(52).size).toBe("7x7");
  });
  it("id da partida vai e volta", () => {
    expect(parseTowerId(towerId(12, 3))).toEqual({ floor: 12, attempt: 3 });
    expect(parseTowerId("torre-0-0")).toBeUndefined();
    expect(parseTowerId("w1-1")).toBeUndefined();
  });
  it("baú a cada 5 andares, de 60 até 200 moedas", () => {
    expect(chestCoins(4)).toBe(0);
    expect(chestCoins(5)).toBe(60);
    expect(chestCoins(10)).toBe(70);
    expect(chestCoins(500)).toBe(200);
  });
});

describe("grades", () => {
  it("a mesma tentativa do mesmo andar dá sempre a mesma grade", () => {
    const a = towerGrid(stock, 7, 1, 42)!;
    expect(towerGrid(stock, 7, 1, 42)).toEqual(a);
    expect(a).toMatchObject({ id: "torre-7-1", number: 7, world: "torre" });
  });
  it("perder troca de grade, e as tentativas não pegam a grade do andar seguinte", () => {
    const of = (floor: number) =>
      [0, 1, 2].map((t) => tag(towerGrid(tagged, floor, t, 9)));
    expect(new Set(of(1)).size).toBe(3);
    expect(of(1).filter((t) => of(2).includes(t))).toEqual([]);
    // Passando das vagas, a tentativa volta à primeira grade do andar.
    expect(tag(towerGrid(tagged, 1, 3, 9))).toBe(of(1)[0]);
  });
  it("uma volta inteira na ordem não repete grade", () => {
    // Andares 1–10 usam 6×6, 3 vagas cada: 30 grades diferentes das 40.
    const picked = new Set<string>();
    for (let f = 1; f <= 10; f++)
      for (let t = 0; t < 3; t++) picked.add(tag(towerGrid(tagged, f, t, 5)));
    expect(picked.size).toBe(30);
  });
  it("sementes diferentes dão ordens diferentes", () => {
    const run = (seed: number) =>
      [1, 2, 3, 4, 5].map((f) => tag(towerGrid(tagged, f, 0, seed)));
    expect(run(1)).not.toEqual(run(2));
  });
  it("sem grade do tamanho, usa outro; sem estoque, nada", () => {
    expect(towerGrid({ "7x7": stock["7x7"] }, 1, 0, 1)).toBeDefined();
    expect(towerGrid({}, 1, 0, 1)).toBeUndefined();
  });
});

describe("rivais", () => {
  it("andares comuns: personagem do nível do andar", () => {
    const r = towerOpponent(1, 0, 3, cast)!;
    expect(["f1", "f2"]).toContain(r.id);
    expect(r.level).toBe("facil");
  });
  it("andares de chefe: chefes em rodízio, no nível do andar", () => {
    const a = towerOpponent(10, 0, 3, cast)!;
    const b = towerOpponent(20, 0, 3, cast)!;
    expect(a.boss && b.boss).toBe(true);
    expect(a.id).not.toBe(b.id);
    expect(a.level).toBe("medio");
  });
});

describe("resultado", () => {
  it("vencer o andar atual sobe e paga o baú; perder conta tentativa", () => {
    let t = newTower(1);
    expect(currentFloor(t)).toBe(1);
    t = applyTowerResult(t, 1, "loss").tower;
    expect(t).toMatchObject({ best: 0, attempts: 1 });
    t = applyTowerResult(t, 1, "draw").tower;
    expect(t.attempts).toBe(2);
    t = applyTowerResult(t, 1, "win").tower;
    expect(t).toMatchObject({ best: 1, attempts: 0, seed: 1 });
    const five = applyTowerResult({ ...t, best: 4 }, 5, "win");
    expect(five.chest).toBe(60);
    // Andar já vencido (partida reaberta) não muda nada.
    expect(applyTowerResult(five.tower, 3, "win")).toEqual({
      tower: five.tower,
      chest: 0,
    });
  });
  it("abre depois da última fase da Aventura", () => {
    const last = levels.at(-1)!.id;
    expect(towerUnlocked(player(), last)).toBe(false);
    expect(towerUnlocked(player({ stars: { [last]: 1 } }), last)).toBe(true);
    expect(towerUnlocked(player({ tower: newTower(1) }), last)).toBe(true);
  });
});

describe("partida da torre", () => {
  const puzzle = levels[0];
  const engine = new PuzzleEngine(puzzle);
  /** Grade inteira fechada com o placar dado. */
  const finished = (p: number, ai: number): Session => {
    const s = engine.start("seed", "facil");
    const keys = puzzle.words.flatMap((w) => positions(w).map((c) => c.key));
    return {
      ...s,
      locked: [...new Set([...s.locked, ...keys])],
      scores: { p, ai },
    };
  };
  const ctx = (floor: number) => ({
    engine,
    puzzleId: towerId(floor, 0),
    sessionKey: `${towerId(floor, 0)}:x`,
    daily: false,
    casual: true,
    date: "2026-12-04",
    towerFloor: floor,
  });
  it("vencer sobe o andar, paga o baú e não dá estrelas", () => {
    const p0 = player({ coins: 0, tower: { best: 4, attempts: 2, seed: 1 } });
    const p = settleSession(p0, finished(30, 5), 0, ctx(5));
    expect(p.tower).toEqual({ best: 5, attempts: 0, seed: 1 });
    expect(p.stars).toEqual(p0.stars);
    expect(p.coins).toBeGreaterThanOrEqual(60);
  });
  it("perder conta mais uma tentativa", () => {
    const p0 = player({ tower: { best: 4, attempts: 2, seed: 1 } });
    const p = settleSession(p0, finished(5, 30), 0, ctx(5));
    expect(p.tower).toEqual({ best: 4, attempts: 3, seed: 1 });
  });
});

describe("nuvem", () => {
  it("leva o melhor andar e vale o maior", () => {
    const local = player({ tower: { best: 3, attempts: 1, seed: 7 } });
    const cloud = parseCloud(
      JSON.stringify(
        toCloud(player({ tower: { best: 9, attempts: 0, seed: 2 } })),
      ),
    )!;
    expect(cloud.towerBest).toBe(9);
    expect(mergeCloud(local, cloud).tower).toEqual({
      best: 9,
      attempts: 0,
      seed: 7,
    });
    expect(mergeTower({ best: 12, attempts: 2, seed: 1 }, 9)).toEqual({
      best: 12,
      attempts: 2,
      seed: 1,
    });
  });
});

describe("estoque gerado", () => {
  const LANGS = ["pt", "en", "es"];
  const file = (l: string) =>
    l === "pt" ? "src/data/tower.json" : `src/data/${l}/tower.json`;
  it.each(LANGS)("estoque em %s tem grades 6×6 e 7×7", (l) => {
    const s: TowerStock = JSON.parse(fs.readFileSync(file(l), "utf8"));
    expect(s["6x6"]?.length).toBeGreaterThanOrEqual(30);
    expect(s["7x7"]?.length).toBeGreaterThanOrEqual(20);
  });
  it.each(LANGS)("toda grade da torre em %s chega ao fim", (l) => {
    const s: TowerStock = JSON.parse(fs.readFileSync(file(l), "utf8"));
    for (const grids of Object.values(s))
      for (const g of grids ?? [])
        expect(finishesForFree(g), `${l} ${g.id}`).toBe(true);
  });
});
