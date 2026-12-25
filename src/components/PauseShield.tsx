import { useEffect } from "react";
import { resyncGamePause, useGamePaused } from "../services/gamePause";

/**
 * Película por cima do jogo enquanto a plataforma pausa (aba escondida, anúncio, menu do portal).
 * Ela só escurece: não segura toque. Qualquer toque ou o mouse passando pelo jogo solta a pausa, e
 * o mesmo gesto já vale para o jogo: se ele chegou ao jogo, nenhum anúncio da plataforma está por
 * cima (a volta do anúncio às vezes não é avisada). Antes a película recebia o toque: o jogo ficava
 * preso (até 21/12) e depois o 1º toque depois de cada anúncio só servia para tirá-la.
 *
 * Os ouvintes ficam na janela, na fase de captura: a pausa solta antes de o botão tocado reagir.
 */
export function PauseShield() {
  const paused = useGamePaused();
  useEffect(() => {
    if (!paused) return;
    const release = () => resyncGamePause(true);
    const move = (e: PointerEvent) => {
      if (e.pointerType === "mouse") release();
    };
    const opts = { capture: true, passive: true } as const;
    // `mousedown`/`touchstart`: navegadores sem eventos de ponteiro (a película nunca soltava neles).
    const downs = ["pointerdown", "mousedown", "touchstart"] as const;
    downs.forEach((name) => window.addEventListener(name, release, opts));
    window.addEventListener("pointermove", move, opts);
    return () => {
      downs.forEach((name) => window.removeEventListener(name, release, opts));
      window.removeEventListener("pointermove", move, opts);
    };
  }, [paused]);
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
        pointerEvents: "none",
      }}
    />
  );
}
