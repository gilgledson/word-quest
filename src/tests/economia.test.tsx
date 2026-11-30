import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";
import { XpBoostButton } from "../features/League";
import {
  XP_BOOST,
  addLeagueXp,
  boostLeft,
  buyXpBoost,
  leagueNow,
} from "../game/league";
import { coinBucket, coinSource, watchCoins } from "../services/coinFlow";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

// Economia: medição das moedas (coins_flow, coins_snapshot, coins_bucket) e o dobro de XP da liga.
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
const props = vi.hoisted(() => [] as [string, string][]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
    setUserProperty: (name: string, value: string) => props.push([name, value]),
  };
});
afterEach(() => {
  cleanup();
  tracked.length = 0;
  props.length = 0;
});

const player = (patch: Partial<Player> = {}): Player =>
  ({ ...structuredClone(initialPlayer), ...patch }) as Player;
const NOW = Date.UTC(2026, 11, 2, 12);

describe("medição das moedas", () => {
  const store = () =>
    create<{ player: { coins: number }; ready: boolean }>(() => ({
      player: { coins: 100 },
      ready: false,
    }));
  it("faixas do saldo", () => {
    expect(coinBucket(0)).toBe("0-99");
    expect(coinBucket(150)).toBe("100-299");
    expect(coinBucket(600)).toBe("600-999");
    expect(coinBucket(2500)).toBe("2000+");
  });
  it("a carga do progresso salvo vira o retrato do saldo, não um ganho", () => {
    const s = store();
    watchCoins(s);
    s.setState({ player: { coins: 750 }, ready: true });
    expect(tracked).toEqual([
      { name: "coins_snapshot", params: { coins: 750, bucket: "600-999" } },
    ]);
    expect(props).toEqual([["coins_bucket", "600-999"]]);
  });
  it("cada mudança sai com a origem marcada, o valor e o saldo", () => {
    const s = store();
    watchCoins(s);
    s.setState({ player: { coins: 280 }, ready: true });
    tracked.length = 0;
    props.length = 0;
    coinSource("partida");
    s.setState({ player: { coins: 330 } });
    coinSource("loja_item");
    s.setState({ player: { coins: 270 } });
    s.setState({ player: { coins: 300 } });
    expect(tracked).toEqual([
      {
        name: "coins_flow",
        params: { source: "partida", kind: "earn", amount: 50, balance: 330 },
      },
      {
        name: "coins_flow",
        params: {
          source: "loja_item",
          kind: "spend",
          amount: 60,
          balance: 270,
        },
      },
      // Sem origem marcada: "outro" (a origem vale para uma mudança só).
      {
        name: "coins_flow",
        params: { source: "outro", kind: "earn", amount: 30, balance: 300 },
      },
    ]);
    // A faixa só é regravada quando muda (330 → 300-599; 270 → 100-299; 300 → 300-599).
    expect(props).toEqual([
      ["coins_bucket", "300-599"],
      ["coins_bucket", "100-299"],
      ["coins_bucket", "300-599"],
    ]);
  });
});

describe("dobro de XP da liga", () => {
  it("custa 120 moedas e liga por 1 hora; comprar de novo estende", () => {
    const p = buyXpBoost(player({ coins: 300 }), NOW);
    expect(p.coins).toBe(180);
    expect(boostLeft(p, NOW)).toBe(XP_BOOST.ms);
    const again = buyXpBoost(p, NOW + 10 * 60_000);
    expect(again.coins).toBe(60);
    expect(boostLeft(again, NOW + 10 * 60_000)).toBe(
      2 * XP_BOOST.ms - 10 * 60_000,
    );
  });
  it("sem moedas suficientes, nada muda", () => {
    const p = player({ coins: 100 });
    expect(buyXpBoost(p, NOW)).toBe(p);
  });
  it("com o dobro ligado, o XP entra em dobro; depois da hora, normal", () => {
    const on = buyXpBoost(player({ coins: 200 }), NOW);
    expect(leagueNow(addLeagueXp(on, 50, NOW + 1000), NOW).xp).toBe(100);
    const later = NOW + XP_BOOST.ms + 1;
    expect(leagueNow(addLeagueXp(on, 50, later), later).xp).toBe(50);
  });
  it("botão na liga: comprar tira as moedas, liga o dobro e mede", () => {
    usePlayer.setState({ player: player({ coins: 300 }), ready: true });
    render(
      <MemoryRouter>
        <XpBoostButton />
      </MemoryRouter>,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Comprar dobro de XP por 1 hora: 120 moedas",
      }),
    );
    expect(usePlayer.getState().player.coins).toBe(180);
    // Ligado: roxo, com o tempo, e o toque compra mais 1 hora.
    const on = screen.getByRole("button", {
      name: "Mais 1 hora de dobro de XP (faltam 60 min): 120 moedas",
    });
    expect(on).toHaveClass("on");
    expect(on).toHaveTextContent("2× 60min");
    expect(tracked).toContainEqual({
      name: "xp_boost_bought",
      params: { price: 120, extend: 0 },
    });
  });
  it("sem moedas, o toque não compra e avisa quanto falta", () => {
    usePlayer.setState({ player: player({ coins: 70 }), ready: true });
    render(
      <MemoryRouter>
        <XpBoostButton />
      </MemoryRouter>,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Comprar dobro de XP por 1 hora: 120 moedas",
      }),
    );
    expect(usePlayer.getState().player.coins).toBe(70);
    expect(screen.getByRole("status")).toHaveTextContent("Faltam 50 moedas");
  });
});
