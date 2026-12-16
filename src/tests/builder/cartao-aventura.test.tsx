import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it } from "vitest";
import { Home } from "../../features/pages";
import { initialPlayer } from "../../services/repository";
import { usePlayer } from "../../stores/player";
import { builderLevels } from "../../game/builder/adventure";
import { BUILDER_FLAG_KEY } from "../../services/featureFlags";

beforeEach(() => localStorage.setItem(BUILDER_FLAG_KEY, "1"));
afterEach(() => {
  cleanup();
  localStorage.removeItem(BUILDER_FLAG_KEY);
});

const veteran = (extra = {}) =>
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      stars: { "vila-1": 3, "vila-2": 2 },
      ...extra,
    },
    ready: true,
  });

const renderHome = () =>
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );

it("trocar para o Construtor sem ter jogado explica o modo e convida a experimentar", () => {
  veteran();
  renderHome();
  fireEvent.click(screen.getByRole("tab", { name: "Construtor de Palavras" }));
  expect(usePlayer.getState().player.adventureMode).toBe("builder");
  expect(screen.getByText(/Novo jeito de jogar: monte palavras/)).toBeVisible();
  expect(screen.getByText("CONSTRUTOR · MUNDO 01")).toBeVisible();
  const first = builderLevels()[0];
  expect(screen.getByRole("link", { name: /Experimentar/ })).toHaveAttribute(
    "href",
    `/construtor/${encodeURIComponent(`adv:${first.id}`)}`,
  );
});

it("depois da primeira fase do Construtor, o card volta a mostrar a trilha normal", () => {
  veteran({
    adventureMode: "builder",
    builderStars: { [builderLevels()[0].id]: 2 },
  });
  renderHome();
  expect(screen.queryByText(/Novo jeito de jogar/)).toBeNull();
  expect(screen.getByText("Fase 2 de 5")).toBeVisible();
  expect(
    screen.getByRole("link", { name: /Continuar aventura/ }),
  ).toBeVisible();
});
