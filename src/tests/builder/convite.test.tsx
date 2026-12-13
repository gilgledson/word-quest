/** Convite discreto do Construtor: faixa na home até a 1ª partida; no Casual sempre (selo NOVO só no início). */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BuilderPromo } from "../../features/builder/BuilderPromo";
import { emptyBuilderStats } from "../../game/builder/progress";
import { initialPlayer } from "../../services/repository";
import { usePlayer } from "../../stores/player";

const show = (place: "home" | "casual") =>
  render(
    <MemoryRouter>
      <BuilderPromo place={place} />
    </MemoryRouter>,
  );

describe("convite do Construtor", () => {
  beforeEach(() => {
    localStorage.setItem("wordquest.builder", "1");
    usePlayer.setState({ player: { ...initialPlayer, name: "Ana" } });
  });
  afterEach(() => {
    cleanup();
    localStorage.removeItem("wordquest.builder");
  });

  it("home: faixa com NOVO e Testar levando ao Construtor", () => {
    show("home");
    expect(screen.getByText("NOVO")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Testar" }).getAttribute("href"),
    ).toBe("/construtor");
  });

  it("home: some depois da 1ª partida do modo; Casual fica, sem o selo", () => {
    usePlayer.setState({
      player: {
        ...initialPlayer,
        name: "Ana",
        builderStats: { ...emptyBuilderStats(), played: 1 },
      },
    });
    show("home");
    expect(screen.queryByRole("link", { name: "Testar" })).toBeNull();
    cleanup();
    show("casual");
    expect(screen.getByRole("link", { name: "Abrir" })).toBeTruthy();
    expect(screen.queryByText("NOVO")).toBeNull();
  });

  it("com o Construtor desligado, nada aparece", () => {
    localStorage.setItem("wordquest.builder", "0");
    show("home");
    show("casual");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
