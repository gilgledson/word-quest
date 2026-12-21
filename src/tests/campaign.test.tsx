import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, it, expect } from "vitest";
import fs from "node:fs";
import { levels, maps, worldLevels } from "../data/catalog";
import { WorldCard } from "../features/WorldCard";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

afterEach(cleanup);
const card = (stars: Record<string, number>) => {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), stars },
    ready: true,
  });
  render(
    <MemoryRouter>
      <WorldCard />
    </MemoryRouter>,
  );
};
const won = (n: number) =>
  Object.fromEntries(levels.slice(0, n).map((l) => [l.id, 3]));

// O mapa das fases saiu (20/12/2026): o cartão do mundo na tela inicial leva direto à fase.
describe("Aventura sem o mapa das fases", () => {
  it("são 10 mundos de 5 fases, numeradas de 1 a 50, cada um com a própria arte", () => {
    expect(maps.map((m) => m.id)).toEqual([
      "vila",
      "floresta",
      "deserto",
      "reino",
      "ilhas",
      "montanhas",
      "vulcao",
      "oceano",
      "nuvens",
      "estrelas",
    ]);
    expect(levels.map((l) => l.number)).toEqual(
      Array.from({ length: 50 }, (_, i) => i + 1),
    );
    for (const m of maps) {
      expect(worldLevels(m.id)).toHaveLength(5);
      expect(fs.existsSync(`public${m.art}`)).toBe(true);
    }
  });
  it("a arte e o botão do cartão abrem a próxima fase, mesmo trocando de mundo", () => {
    card(won(5));
    expect(
      screen.getByRole("link", { name: "Jogar: Floresta dos Enigmas" }),
    ).toHaveAttribute("href", "/play/floresta-6");
    expect(
      screen.getByRole("link", { name: /Continuar aventura/ }),
    ).toHaveAttribute("href", "/play/floresta-6");
    expect(document.querySelector('a[href^="/map"]')).toBeNull();
  });
  it("com a Aventura toda vencida, o cartão vira a Torre e nada leva ao mapa", () => {
    card(won(levels.length));
    expect(document.querySelector(".tower-card")).not.toBeNull();
    expect(document.querySelector('a[href^="/map"]')).toBeNull();
  });
});
