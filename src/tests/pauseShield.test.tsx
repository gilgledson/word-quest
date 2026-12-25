import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

/** O jogo (um botão) com a película por cima, pausado como depois de um anúncio. */
function pausedGame() {
  // Como a Playgama: só solta quando quem pausou recebe um toque/mouse (byTouch).
  setPauseResync((byTouch) => byTouch && setGamePaused(false));
  const onClick = vi.fn(() => isGamePaused());
  render(
    <>
      <button onClick={onClick}>Próxima fase</button>
      <PauseShield />
    </>,
  );
  act(() => setGamePaused(true));
  return {
    shield: screen.getByTestId("pause-shield"),
    button: screen.getByRole("button", { name: "Próxima fase" }),
    onClick,
  };
}

describe("Película da pausa", () => {
  it("só escurece: não fica com o toque", () => {
    const { shield } = pausedGame();
    expect(shield.style.pointerEvents).toBe("none");
  });

  it("mouse passando pelo jogo solta a pausa (o anúncio já saiu da frente)", () => {
    const { button } = pausedGame();
    fireEvent.pointerMove(button, { pointerType: "mouse" });
    expect(isGamePaused()).toBe(false);
    expect(screen.queryByTestId("pause-shield")).toBeNull();
  });

  it("dedo arrastando não solta sozinho (só o toque que começa)", () => {
    const { button } = pausedGame();
    fireEvent.pointerMove(button, { pointerType: "touch" });
    expect(isGamePaused()).toBe(true);
  });

  it("o toque que solta a pausa já vale para o jogo", () => {
    const { button, onClick } = pausedGame();
    // Um toque de verdade: ponteiro desce, sobe e vira clique no botão que estava sob a película.
    fireEvent.pointerDown(button, { pointerType: "touch" });
    expect(isGamePaused()).toBe(false);
    fireEvent.pointerUp(button, { pointerType: "touch" });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    // O botão reagiu com a pausa já solta.
    expect(onClick).toHaveReturnedWith(false);
    expect(screen.queryByTestId("pause-shield")).toBeNull();
  });

  it("navegador sem eventos de ponteiro: mousedown e touchstart também soltam", () => {
    const first = pausedGame();
    fireEvent.mouseDown(first.button);
    expect(isGamePaused()).toBe(false);
    cleanup();
    const second = pausedGame();
    fireEvent.touchStart(second.button);
    expect(isGamePaused()).toBe(false);
  });

  it("sem pausa não há película nem ouvinte na janela", () => {
    const resync = vi.fn();
    setPauseResync(resync);
    render(<PauseShield />);
    expect(screen.queryByTestId("pause-shield")).toBeNull();
    fireEvent.pointerDown(document.body);
    expect(resync).not.toHaveBeenCalled();
  });
});
