import { useGamePaused } from "../services/gamePause";

/** Película por cima do jogo enquanto a plataforma pausa: nenhum toque passa até ela soltar. */
export function PauseShield() {
  const paused = useGamePaused();
  if (!paused) return null;
  return (
    <div
      data-testid="pause-shield"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483000,
        background: "rgba(0, 0, 0, 0.35)",
        touchAction: "none",
      }}
      onPointerDownCapture={(e) => e.preventDefault()}
    />
  );
}
