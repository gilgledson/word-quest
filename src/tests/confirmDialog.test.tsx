import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "../components/ConfirmDialog";

afterEach(cleanup);

describe("Confirmação dentro do jogo", () => {
  it("pergunta, Cancelar e Sim chamam cada um o seu", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        title="Passar a vez sem jogar?"
        yes="Passar"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByRole("alertdialog").textContent).toContain(
      "Passar a vez sem jogar?",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Passar" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("o Construtor não usa mais o alerta nativo (bloqueado nos portais)", () => {
    const src = readFileSync("src/features/builder/BuilderPage.tsx", "utf8");
    expect(src).not.toMatch(/window\.confirm\(/);
  });
});
