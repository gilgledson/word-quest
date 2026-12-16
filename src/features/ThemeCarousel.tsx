import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { onlineText as T } from "../i18n/online";

/**
 * Carrossel horizontal dos temas (tela Criar partida): rola com o dedo, com as setas dos lados,
 * arrastando com o mouse e com a rodinha. As setas somem quando não há mais para onde ir.
 */
export function ThemeCarousel({
  label,
  labelledBy,
  className = "",
  children,
}: {
  label: string;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(
    null,
  );
  const update = () => {
    const el = row.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft <= 4,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
    });
  };
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    update();
    // O escolhido aparece inteiro ao abrir (ex.: tema vindo de um link).
    el.querySelector<HTMLElement>("[aria-checked='true']")?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    });
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", update);
    };
  }, []);
  const step = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    el.scrollBy?.({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };
  return (
    <div className={`theme-carousel ${className}`}>
      {!edges.start && (
        <button
          type="button"
          className="theme-carousel-arrow prev"
          aria-label={T.prevThemes}
          tabIndex={-1}
          onClick={() => step(-1)}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
      )}
      <div
        ref={row}
        className="online-themes online-theme-row"
        role="radiogroup"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        onScroll={update}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse" || !row.current) return;
          drag.current = {
            x: e.clientX,
            left: row.current.scrollLeft,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !row.current) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 6) d.moved = true;
          if (d.moved) row.current.scrollLeft = d.left - dx;
        }}
        onPointerUp={() => {
          // Soltou depois de arrastar: o clique que vem a seguir não escolhe tema.
          const moved = drag.current?.moved;
          drag.current = null;
          if (moved)
            row.current?.addEventListener(
              "click",
              (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
              },
              { capture: true, once: true },
            );
        }}
        onPointerLeave={() => {
          drag.current = null;
        }}
      >
        {children}
      </div>
      {!edges.end && (
        <button
          type="button"
          className="theme-carousel-arrow next"
          aria-label={T.nextThemes}
          tabIndex={-1}
          onClick={() => step(1)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
