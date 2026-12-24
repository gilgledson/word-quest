import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { RETURN_MS } from "./useLetterDrag";
import { toStage } from "../web/stage";

interface Flight {
  id: number;
  tileId: string;
  letter: string;
  from: DOMRect;
  /** Onde a letra chega; lido já com a tela atualizada (a casa ou o lugar no banco). */
  to: () => DOMRect | null | undefined;
  /** Letra errada: a peça fica vermelha e treme na casa antes de voltar ao banco. */
  wrong?: boolean;
}
/** Tempo que a letra errada treme na casa antes de voar de volta. */
export const WRONG_HOLD_MS = 340;
/** Tempo que a peça recusada fica marcada em vermelho no banco. */
export const REJECTED_MS = 1500;
// Em px do palco (src/web/stage.ts): a peça que voa é fixa dentro dele.
const centre = (r: DOMRect) =>
  toStage(r.left + r.width / 2, r.top + r.height / 2);

/**
 * Voos curtos de uma letra entre o banco e a grade (tocar numa peça, devolver uma letra,
 * letra errada que volta). Enquanto voa, a peça fica invisível no destino (`flying`).
 * Sem animações, sem movimento reduzido ou sem espaço medido (jsdom), não há voo.
 * `rejected` são as peças recusadas (letra errada no ✓ ou letra que a casa não aceita): ficam
 * marcadas em vermelho no banco por `REJECTED_MS`, com ou sem voo.
 */
export function useTileFlights(enabled: boolean) {
  const [flights, setFlights] = useState<Flight[]>([]);
  const counter = useRef(0);
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach((t) => window.clearTimeout(t));
  }, []);
  /** Marca a peça em vermelho no banco (de novo, se já estava marcada). */
  const reject = useCallback(
    (tileId: string) => {
      if (!enabled) return;
      window.clearTimeout(timers.current.get(tileId));
      setRejected((all) => new Set(all).add(tileId));
      timers.current.set(
        tileId,
        window.setTimeout(() => {
          timers.current.delete(tileId);
          setRejected((all) => {
            const next = new Set(all);
            next.delete(tileId);
            return next;
          });
        }, REJECTED_MS),
      );
    },
    [enabled],
  );
  const flying = useMemo(
    () => new Set(flights.map((f) => f.tileId)),
    [flights],
  );
  const launch = useCallback(
    (
      tileId: string,
      letter: string,
      from: DOMRect | null | undefined,
      to: Flight["to"],
      wrong = false,
    ) => {
      const calm = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (!enabled || calm || !from?.width) {
        // Sem voo, a peça já está no banco: a marca vermelha aparece na hora.
        if (wrong) reject(tileId);
        return;
      }
      setFlights((all) => [
        ...all.filter((f) => f.tileId !== tileId),
        { id: ++counter.current, tileId, letter, from, to, wrong },
      ]);
    },
    [enabled, reject],
  );
  const land = useCallback(
    (flight: Flight) => {
      setFlights((all) => all.filter((f) => f.id !== flight.id));
      if (flight.wrong) reject(flight.tileId);
    },
    [reject],
  );
  return { flights, flying, rejected, launch, land, reject };
}

function FlyingTile({
  flight,
  land,
}: {
  flight: Flight;
  land: (flight: Flight) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const to = flight.to();
    if (!el || !to?.width) {
      land(flight);
      return;
    }
    const at = (r: DOMRect) => {
      const c = centre(r);
      return `translate3d(${c.x}px, ${c.y}px, 0) translate(-50%, -50%)`;
    };
    el.style.transform = at(flight.from);
    // Força o estilo inicial antes de ligar a transição.
    void el.getBoundingClientRect();
    const go = () => {
      el.style.transition = `transform ${RETURN_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      el.style.transform = at(to);
    };
    // A letra errada espera na casa (vermelha, tremendo) antes de voltar.
    const hold = flight.wrong ? WRONG_HOLD_MS : 0;
    const start = hold ? window.setTimeout(go, hold) : undefined;
    if (!hold) go();
    const timer = window.setTimeout(() => land(flight), hold + RETURN_MS + 20);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(timer);
    };
    // O voo é montado uma vez; `flight` não muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={ref}
      className={`tile-flight ${flight.wrong ? "wrong" : ""}`}
      aria-hidden="true"
    >
      {flight.letter}
    </div>
  );
}

export function TileFlights({
  flights,
  land,
}: {
  flights: Flight[];
  land: (flight: Flight) => void;
}) {
  if (!flights.length) return null;
  return createPortal(
    <>
      {flights.map((f) => (
        <FlyingTile key={f.id} flight={f} land={land} />
      ))}
    </>,
    document.body,
  );
}
