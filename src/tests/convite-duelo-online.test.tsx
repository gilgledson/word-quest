import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PuzzlePage } from "../features/PuzzlePage";
import { levels } from "../data/catalog";
import { PuzzleEngine, type Session } from "../game/crossword-engine";
import { initialPlayer, type Player } from "../services/repository";
import { memoryBackend, setOnlineBackend } from "../services/online";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
afterEach(() => {
  cleanup();
  setOnlineBackend(undefined);
});

/** Partida vencida na fase `n` (duelo de 6 rodadas encerrado na vez do jogador). */
function won(n: number): Session {
  const s = new PuzzleEngine(levels[n - 1]).start("t", "facil");
  return {
    ...s,
    versus: { ...s.versus, rounds: 6, rngCount: 6, turn: "p" },
    scores: { p: 20, ai: 4 },
  };
}
function open(n: number, patch: Partial<Player> = {}) {
  const id = levels[n - 1].id;
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      tutorialDone: true,
      // Fases anteriores vencidas: a fase `n` está aberta.
      stars: Object.fromEntries(levels.slice(0, n - 1).map((l) => [l.id, 3])),
      sessions: { [`vs:${id}:facil`]: won(n) },
      ...patch,
    },
    ready: true,
  });
  render(
    <MemoryRouter initialEntries={[`/play/${id}`]}>
      <Routes>
        <Route path="/play/:id" element={<PuzzlePage />} />
      </Routes>
    </MemoryRouter>,
  );
}
const cta = () => screen.queryByRole("link", { name: /Duelar online/ });

describe("convite para o duelo online no fim da fase", () => {
  it("vencer a fase 2 sem nunca ter procurado oponente mostra o convite em destaque", () => {
    setOnlineBackend(memoryBackend().as("me"));
    open(2);
    expect(screen.getByText("Você venceu!")).toBeInTheDocument();
    expect(cta()).toHaveAttribute("href", "/online/procurar");
    expect(
      screen.getByText("Agora contra gente de verdade!"),
    ).toBeInTheDocument();
    // O convite pequeno de chamar amigo não aparece junto.
    expect(
      screen.queryByRole("link", { name: "Desafiar um amigo online" }),
    ).toBeNull();
  });
  it("não aparece na fase 1, depois da fase 8, nem para quem já procurou oponente", () => {
    setOnlineBackend(memoryBackend().as("me"));
    open(1);
    expect(cta()).toBeNull();
    cleanup();
    open(9);
    expect(cta()).toBeNull();
    cleanup();
    open(3, { onlineSearched: true });
    expect(cta()).toBeNull();
  });
});
