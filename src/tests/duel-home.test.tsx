import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { DuelHomeBanner } from "../features/DuelHome";

vi.mock("../features/HomeCards", () => ({
  useBannerFits: () => ({ ref: { current: null }, fits: true }),
}));

describe("aviso do duelo por turnos na tela inicial", () => {
  afterEach(cleanup);

  it("fica sempre (sem fechar) e Duelar abre a procura de oponente", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route index element={<DuelHomeBanner />} />
          <Route path="online/procurar" element={<h1>procura</h1>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Duelo contra pessoas")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Fechar/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Duelar" }));
    expect(
      screen.getByRole("heading", { name: "procura" }),
    ).toBeInTheDocument();
  });
});
