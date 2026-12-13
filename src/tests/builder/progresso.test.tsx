/** Trilhas independentes, saves antigos, save na nuvem e o card da home. */
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  builderLevels,
  builderProgress,
  isBuilderUnlocked,
  builderStars,
  builderChestsEarned,
} from "../../game/builder/adventure";
import {
  addToStats,
  emptyBuilderStats,
  winRate,
} from "../../game/builder/progress";
import { mergeCloud, parseCloud, toCloud } from "../../game/cloudSave";
import { initialPlayer, type Player } from "../../services/repository";
import { usePlayer } from "../../stores/player";
import { WorldCard } from "../../features/WorldCard";
import { levels } from "../../data/catalog";
import { createGame } from "../../game/builder/game";
import { makeConfig } from "../../game/builder/config";
import { settleGame, saveGame } from "../../features/builder/localGames";

const base = (): Player => ({ ...initialPlayer, name: "Ana" });

describe("duas trilhas independentes", () => {
  it("50 fases do Construtor nos mesmos 10 mundos, ids que não colidem com as cruzadas", () => {
    const all = builderLevels();
    expect(all).toHaveLength(50);
    expect(new Set(all.map((l) => l.world)).size).toBe(10);
    const classic = new Set(levels.map((l) => l.id));
    for (const l of all) expect(classic.has(l.id)).toBe(false);
  });

  it("estrelas de uma trilha não abrem fases da outra", () => {
    const all = builderLevels();
    const classicStars = Object.fromEntries(
      levels.slice(0, 25).map((l) => [l.id, 3]),
    );
    // Mundo 5 das cruzadas vencido, Construtor do zero: só a fase 1 do Construtor abre
    expect(isBuilderUnlocked(all[0], classicStars, all)).toBe(true);
    expect(isBuilderUnlocked(all[1], classicStars, all)).toBe(false);
    expect(builderProgress({}).wins).toBe(0);
    expect(builderProgress({ [all[0].id]: 2 }).steps[1].state).toBe("current");
  });

  it("estrelas pela margem e baú a cada 5 fases", () => {
    expect(builderStars(30, 10, true)).toBe(3);
    expect(builderStars(24, 20, true)).toBe(2);
    expect(builderStars(21, 20, true)).toBe(1);
    expect(builderStars(10, 20, false)).toBe(0);
    const five = Object.fromEntries(
      builderLevels()
        .slice(0, 5)
        .map((l) => [l.id, 1]),
    );
    expect(builderChestsEarned(five)).toBe(1);
  });
});

describe("compatibilidade", () => {
  it("save antigo (sem campos do Construtor) continua igual depois da nuvem", () => {
    const old = {
      ...base(),
      coins: 340,
      stars: { "vila-1": 3 },
      chestsOpened: 2,
    };
    const merged = mergeCloud(old, parseCloud(JSON.stringify(toCloud(old)))!);
    expect(merged.coins).toBe(340);
    expect(merged.stars).toEqual({ "vila-1": 3 });
    expect(merged.builderStars).toBeUndefined();
  });

  it("estrelas e estatísticas do Construtor vão e voltam da nuvem pelo maior valor", () => {
    const a = {
      ...base(),
      builderStars: { "c:vila:1": 1 },
      builderStats: { ...emptyBuilderStats(), wins: 2, longestWord: "CASA" },
    };
    const cloud = parseCloud(
      JSON.stringify(
        toCloud({
          ...base(),
          builderStars: { "c:vila:1": 3, "c:vila:2": 1 },
          builderStats: {
            ...emptyBuilderStats(),
            wins: 1,
            longestWord: "GIRASSOL",
          },
        }),
      ),
    );
    const m = mergeCloud(a, cloud!);
    expect(m.builderStars).toEqual({ "c:vila:1": 3, "c:vila:2": 1 });
    expect(m.builderStats?.wins).toBe(2);
    expect(m.builderStats?.longestWord).toBe("GIRASSOL");
    // lixo na nuvem é descartado
    const junk = {
      ...toCloud(base()),
      builderStars: { "vila-1": 3, "c:x:1": "a" },
    };
    expect(parseCloud(JSON.stringify(junk))?.builderStars).toBeUndefined();
  });
});

describe("resultado offline pago uma vez só", () => {
  it("settleGame marca settled no mesmo update; chamar de novo não paga de novo", () => {
    const s = createGame(makeConfig("rapida"), "pago");
    const done = {
      ...s,
      status: "finished" as const,
      winner: 0,
      scores: [40, 10],
      endReason: "bag" as const,
    };
    let p = saveGame(base(), "adv:c:vila:1", {
      kind: "adventure",
      levelId: "c:vila:1",
      me: 0,
      createdAt: 1,
      state: done,
    });
    const coins = p.coins;
    p = settleGame(p, "adv:c:vila:1");
    expect(p.coins).toBeGreaterThan(coins);
    expect(p.builderStars?.["c:vila:1"]).toBe(3);
    expect(p.builderStats?.wins).toBe(1);
    const again = settleGame(p, "adv:c:vila:1");
    expect(again.coins).toBe(p.coins);
    expect(again.builderStats?.played).toBe(1);
    // as estrelas das cruzadas não mudam
    expect(again.stars).toEqual(base().stars);
  });

  it("estatísticas e percentual de vitórias", () => {
    const s = createGame(makeConfig("rapida"), "st");
    const st = addToStats(
      undefined,
      { ...s, winner: -1, status: "finished" },
      0,
    );
    expect(st.draws).toBe(1);
    expect(winRate({ ...st, wins: 3, losses: 1 })).toBe(60);
  });
});

describe("card da Aventura", () => {
  afterEach(cleanup);
  beforeEach(() => {
    localStorage.setItem("wordquest.builder", "1");
    usePlayer.setState({ player: base() });
  });

  it("alterna a trilha sem mexer em moedas e lembra a escolha", () => {
    render(
      <MemoryRouter>
        <WorldCard />
      </MemoryRouter>,
    );
    const before = usePlayer.getState().player.coins;
    fireEvent.click(
      screen.getByRole("tab", { name: "Construtor de Palavras" }),
    );
    expect(usePlayer.getState().player.adventureMode).toBe("builder");
    expect(
      screen.getByRole("link", { name: /primeira fase/i }).getAttribute("href"),
    ).toContain("/construtor/adv");
    expect(usePlayer.getState().player.coins).toBe(before);
    fireEvent.click(screen.getByRole("tab", { name: "Palavras Cruzadas" }));
    expect(usePlayer.getState().player.adventureMode).toBe("crossword");
  });

  it("com a flag desligada, nada do Construtor aparece", () => {
    localStorage.setItem("wordquest.builder", "0");
    render(
      <MemoryRouter>
        <WorldCard />
      </MemoryRouter>,
    );
    expect(
      screen.queryByRole("tab", { name: "Construtor de Palavras" }),
    ).toBeNull();
    localStorage.removeItem("wordquest.builder");
  });
});
