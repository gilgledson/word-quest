import { useLayoutEffect, useState, type CSSProperties } from "react";
import { GAME_ANIMATIONS } from "../animation.config";
import type { Rect } from "../animation.types";
import { measureCells } from "../utils/animationGeometry";

interface Props {
  container: HTMLElement | null;
  cellId: string;
  letter: string;
  reduced: boolean;
}

/**
 * Letra rejeitada no ✓: a casa fica vermelha, com a letra errada e um ✕ no canto, por mais de um
 * segundo depois que a peça voltou ao banco (o voo é do `useTileFlights`). É uma marca visual; o
 * motor já devolveu a peça.
 */
export function LetterRejectEffect({
  container,
  cellId,
  letter,
  reduced,
}: Props) {
  const [at, setAt] = useState<Rect | null>(null);
  useLayoutEffect(() => {
    if (!container) return;
    setAt(measureCells(container, [cellId])?.rect ?? null);
  }, [container, cellId]);
  if (!at) return null;
  return (
    <span
      className={`fx-reject ${reduced ? "reduced" : ""}`}
      data-testid="fx-reject"
      aria-hidden="true"
      style={
        {
          left: at.x,
          top: at.y,
          width: at.w,
          height: at.h,
          fontSize: Math.round(at.h * 0.52),
          "--fx-total": `${GAME_ANIMATIONS.incorrect}ms`,
        } as CSSProperties
      }
    >
      {letter}
    </span>
  );
}
