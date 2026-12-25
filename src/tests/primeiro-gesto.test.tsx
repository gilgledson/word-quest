import { render, fireEvent, cleanup, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PuzzlePage } from "../features/PuzzlePage";
import { inputSummary } from "../features/puzzle/inputMethod";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});
beforeEach(() => {
  tracked.length = 0;
});
afterEach(() => cleanup());

function open(patch: Partial<typeof initialPlayer> = {}) {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), ...patch },
    ready: true,
  });
  render(
    <MemoryRouter initialEntries={["/play/vila-1"]}>
      <Routes>
        <Route path="/play/:id" element={<PuzzlePage />} />
      </Routes>
    </MemoryRouter>,
  );
}
/** Letra que o guia pede agora. */
const next = () =>
  document.querySelector(".coach-progress strong")?.textContent ?? "";
const pendingCells = () => document.querySelectorAll(".cell.pending").length;
const press = (key: string) =>
  act(() => {
    fireEvent.keyDown(window, { key });
  });
const via = () =>
  (
    tracked.find((t) => t.name === "tutorial_letter")?.params as
      { via?: string } | undefined
  )?.via;

describe("Primeiro gesto da fase 1", () => {
  it("diz o gesto com todas as letras e esconde o 0 de N", () => {
    open();
    const first = document.querySelector(".coach-first")?.textContent ?? "";
    expect(first).toMatch(new RegExp(`(Toque|Clique) na letra ${next()}`));
    expect(document.querySelector(".coach-progress")?.textContent).not.toMatch(
      /0 de \d letras/,
    );
  });

  it("digitar a letra no teclado joga a peça (e o funil marca via=key)", () => {
    open();
    press(next().toLowerCase());
    expect(pendingCells()).toBe(1);
    expect(via()).toBe("key");
    // A instrução do primeiro gesto dá lugar ao progresso.
    expect(document.querySelector(".coach-first")).toBeNull();
  });

  it("clicar na casa vazia da palavra guiada joga a letra dela (via=cell)", () => {
    open();
    const cell = [...document.querySelectorAll(".cell.letter.active")].find(
      (c) => !c.textContent?.trim().replace(/\d×/, ""),
    )!;
    act(() => {
      fireEvent.click(cell);
    });
    expect(pendingCells()).toBe(1);
    expect(via()).toBe("cell");
  });

  it("Backspace devolve a última letra e Enter confirma a palavra inteira", () => {
    open();
    press(next());
    press(next());
    expect(pendingCells()).toBe(2);
    press("Backspace");
    expect(pendingCells()).toBe(1);
    for (let i = 0; i < 8 && next(); i++) press(next());
    expect(document.querySelector(".coach")?.getAttribute("data-step")).toBe(
      "confirm",
    );
    press("Enter");
    expect(usePlayer.getState().player.tipsSeen).toContain("palavra");
  });

  it("letra que não está no banco não joga nada", () => {
    open();
    const bank = [...document.querySelectorAll(".letter-bank button")].map(
      (b) => b.textContent?.trim().charAt(0),
    );
    const absent = "QXZWYKJ".split("").find((l) => !bank.includes(l))!;
    press(absent);
    expect(pendingCells()).toBe(0);
    // Aviso visível: no tutorial ele fica preso ao balão (a camada escura cobriria o banco).
    expect(document.querySelector(".coach-alert")?.textContent).toBe(
      `Você não tem a letra ${absent}`,
    );
  });

  it("fora do tutorial a letra que falta aparece sob o banco", () => {
    open({ tutorialDone: true, tourDone: true });
    const bank = [...document.querySelectorAll(".letter-bank button")].map(
      (b) => b.textContent?.trim().charAt(0),
    );
    const absent = "QXZWYKJ".split("").find((l) => !bank.includes(l))!;
    press(absent);
    expect(document.querySelector(".bank-missing")?.textContent).toBe(
      `Você não tem a letra ${absent}`,
    );
  });

  it("com Ctrl/Cmd apertado o teclado fica com o navegador", () => {
    open();
    act(() => {
      fireEvent.keyDown(window, { key: next(), ctrlKey: true });
    });
    expect(pendingCells()).toBe(0);
  });
});

describe("Forma de jogar (input_method)", () => {
  it("resume a partida pela forma principal ou 'mixed'", () => {
    expect(
      inputSummary({ tap: 0, drag: 1, cell: 0, key: 9 }, "mouse"),
    ).toMatchObject({
      input: "key",
      pointer: "mouse",
      letters: 10,
      key_letters: 9,
    });
    expect(
      inputSummary({ tap: 3, drag: 3, cell: 0, key: 4 }, "mouse")?.input,
    ).toBe("mixed");
    expect(
      inputSummary({ tap: 0, drag: 0, cell: 0, key: 0 }, "touch"),
    ).toBeUndefined();
  });

  it("manda um evento ao sair da partida, com as letras do teclado", () => {
    open();
    press(next());
    press(next());
    expect(tracked.some((t) => t.name === "input_method")).toBe(false);
    cleanup();
    const sent = tracked.filter((t) => t.name === "input_method");
    expect(sent).toHaveLength(1);
    expect(sent[0].params).toMatchObject({
      input: "key",
      key_letters: 2,
      finished: "false",
    });
  });

  it("sem nenhuma letra posta não manda nada", () => {
    open();
    cleanup();
    expect(tracked.some((t) => t.name === "input_method")).toBe(false);
  });
});
