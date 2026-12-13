import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TemaIA } from "../game/temaIA";
import { TemaIANota } from "../features/puzzle/TemaIANota";
import { avaliarTema, notaDoTema, useTemasIA } from "../services/temaIA";

const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const real = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...real,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});
// Sem Firebase nos testes: a nota fica no aparelho e no Analytics.
vi.mock("../services/firebaseUser", () => ({
  firebaseUid: () => Promise.reject(new Error("sem firebase")),
}));

const tema: TemaIA = {
  id: "ia-harry-potter-1",
  nome: "Harry Potter",
  pedido: "Harry Potter",
  aviso: "",
  lang: "es",
  palavras: [],
  criadoEm: 1,
  grades: [],
};

beforeEach(() => {
  localStorage.clear();
  tracked.length = 0;
  useTemasIA.setState({ temas: [tema], partidas: {}, notas: undefined });
});
afterEach(cleanup);

describe("Nota do tabuleiro do Crie seu tema", () => {
  it("pede a nota no fim, guarda, agradece e manda o evento", () => {
    render(<TemaIANota tema={tema} puzzleId="casual-ia-x-1" />);
    expect(tracked).toContainEqual({ name: "tema_ia_rate_shown" });
    fireEvent.click(screen.getByRole("button", { name: "4 estrelas" }));
    expect(screen.getByRole("status")).toHaveTextContent("Obrigado pela nota");
    expect(notaDoTema(useTemasIA.getState(), tema.id)).toBe(4);
    expect(tracked).toContainEqual({
      name: "tema_ia_rated",
      params: { stars: 4, theme: "harry potter" },
    });
    expect(
      JSON.parse(localStorage.getItem("wordquest.temasIA") ?? "{}").notas,
    ).toEqual({ [tema.id]: 4 });
  });
  it("quem já deu nota a este tema não vê o pedido de novo", async () => {
    await avaliarTema(tema, 5);
    const { container } = render(<TemaIANota tema={tema} />);
    expect(container).toBeEmptyDOMElement();
    expect(tracked.filter((e) => e.name === "tema_ia_rate_shown")).toEqual([]);
  });
  it("a nota fica sempre entre 1 e 5", async () => {
    await avaliarTema(tema, 9);
    expect(notaDoTema(useTemasIA.getState(), tema.id)).toBe(5);
  });
});
