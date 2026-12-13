import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it } from "vitest";
import { Tower } from "../features/Tower";
import { levels } from "../data/catalog";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

/** Tela da Torre das Palavras: andares em volta do atual, baú, chefe e o card do andar. */
afterEach(cleanup);
const last = levels.at(-1)!.id;
const show = (patch: Partial<Player>) => {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), ...patch },
    ready: true,
  });
  render(
    <MemoryRouter>
      <Tower />
    </MemoryRouter>,
  );
};

it("fechada enquanto a Aventura não termina", () => {
  show({});
  expect(screen.getByText(/Vença a última fase da Aventura/)).toBeVisible();
});

it("mostra dois andares acima e dois abaixo do atual, com baú e o card do andar", () => {
  show({
    stars: { [last]: 3 },
    tower: { best: 12, attempts: 2, seed: 1 },
  });
  const floors = within(
    screen.getByRole("list", { name: "Torre das Palavras" }),
  )
    .getAllByRole("listitem")
    .map((li) => li.getAttribute("aria-label"));
  expect(floors).toEqual([
    "Andar 15 · Baú de 60 moedas",
    "Andar 14",
    "Andar 13",
    "Andar 12 · Vencido",
    "Andar 11 · Vencido",
  ]);
  expect(
    screen.getByRole("listitem", { current: "step" }),
  ).toHaveAccessibleName("Andar 13");
  expect(screen.getByText("Melhor andar: 12")).toBeVisible();
  expect(screen.getByText("2 tentativas neste andar")).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Andar 13 · Grade 6×6" }),
  ).toBeVisible();
});

it("andar de chefe ganha a marca no card e na lista", () => {
  show({ stars: { [last]: 3 }, tower: { best: 9, attempts: 0, seed: 1 } });
  expect(
    screen.getByRole("listitem", { current: "step" }),
  ).toHaveAccessibleName("Andar 10 · Chefe · Baú de 50 moedas");
  expect(
    screen.getByRole("heading", { name: /Andar 10.*Chefe/ }),
  ).toBeVisible();
});

it("no primeiro andar não há andares vencidos", () => {
  show({ stars: { [last]: 3 } });
  const floors = within(
    screen.getByRole("list", { name: "Torre das Palavras" }),
  )
    .getAllByRole("listitem")
    .map((li) => li.getAttribute("aria-label"));
  expect(floors).toEqual(["Andar 3", "Andar 2", "Andar 1"]);
});

it("todo rival da torre tem o desenho de corpo inteiro para a varanda", async () => {
  const { existsSync } = await import("node:fs");
  const cast: { id: string }[] = (await import("../data/opponents.json"))
    .default.opponents;
  for (const o of cast)
    expect(existsSync(`public/art/torre/rivais/${o.id}.webp`), o.id).toBe(true);
});
