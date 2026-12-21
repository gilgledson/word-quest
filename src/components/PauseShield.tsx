import { resyncGamePause, useGamePaused } from "../services/gamePause";

/**
 * Película por cima do jogo enquanto a plataforma pausa: nenhum toque passa até ela soltar. Um toque
 * nela confere com a plataforma se a pausa ainda vale (se a volta do anúncio não foi avisada, solta).
 */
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
      onPointerDownCapture={(e) => {
        e.preventDefault();
        resyncGamePause();
      }}
    />
  );
}
