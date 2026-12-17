import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { DuelHomeBanner } from "../features/DuelHome";

vi.mock("../features/HomeCards", () => ({
  useBannerFits: () => ({ ref: { current: null }, fits: true }),
}));

function Where() {
  const { pathname, search } = useLocation();
  return <h1>{pathname + search}</h1>;
}

describe("aviso do duelo por turnos na tela inicial", () => {
  afterEach(cleanup);

  it("fica sempre (sem fechar) e Duelar abre a procura só de pessoas", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route index element={<DuelHomeBanner />} />
          <Route path="online/procurar" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Duelo contra pessoas")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Fechar/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Duelar" }));
    expect(
      screen.getByRole("heading", { name: "/online/procurar?pessoas=1" }),
    ).toBeInTheDocument();
  });
});
