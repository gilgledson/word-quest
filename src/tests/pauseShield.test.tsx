import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PauseShield } from "../components/PauseShield";
import {
  isGamePaused,
  setGamePaused,
  setPauseResync,
} from "../services/gamePause";

afterEach(() => {
  cleanup();
  setPauseResync(undefined);
  act(() => setGamePaused(false));
});

function pausedShield() {
  // Como a Playgama: só solta quando quem pausou recebe um toque/mouse (byTouch).
  setPauseResync((byTouch) => byTouch && setGamePaused(false));
  render(<PauseShield />);
  act(() => setGamePaused(true));
  return screen.getByTestId("pause-shield");
}

describe("Película da pausa", () => {
  it("mouse passando por cima solta a pausa (o anúncio já saiu da frente)", () => {
    const shield = pausedShield();
    fireEvent.pointerMove(shield, { pointerType: "mouse" });
    expect(isGamePaused()).toBe(false);
    expect(screen.queryByTestId("pause-shield")).toBeNull();
  });

  it("toque solta a pausa", () => {
    const shield = pausedShield();
    fireEvent.pointerDown(shield, { pointerType: "touch" });
    expect(isGamePaused()).toBe(false);
  });
});
