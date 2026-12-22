import { resyncGamePause, useGamePaused } from "../services/gamePause";

/**
 * Película por cima do jogo enquanto a plataforma pausa: nenhum toque passa até ela soltar. Um toque
 * nela solta a pausa: se o toque chegou ao jogo, nenhum anúncio da plataforma está por cima (a volta
 * do anúncio às vezes não é avisada e o jogo ficava preso). O mouse passando por cima também solta
 * (no computador o 1º clique depois do anúncio já vale para o jogo).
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
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") resyncGamePause(true);
      }}
      onPointerDownCapture={(e) => {
        e.preventDefault();
        resyncGamePause(true);
      }}
    />
  );
}
