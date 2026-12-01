import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BookOpen, ZoomIn, ZoomOut } from "lucide-react";
import { cellKey } from "../../game/builder/board";
import type { Board, Tile } from "../../game/builder/types";
import type { useLetterDrag } from "../../hooks/useLetterDrag";
import { BT } from "../../i18n/builder";

interface Props {
  board: Board;
  /** Peças da jogada em montagem, por casa. */
  pending: Record<string, Tile>;
  /** Casas da última jogada do adversário. */
  lastCells: string[];
  /** Casas de palavras válidas e inválidas da jogada em montagem. */
  validCells: Set<string>;
  invalidCells: Set<string>;
  /** Casas vizinhas às letras (ajuda visual, quando ligada). */
  hints: Set<string>;
  mine: boolean;
  /** Peça selecionada no banco: o toque numa casa vazia a coloca ali. */
  selected: string | null;
  letterDrag: ReturnType<typeof useLetterDrag>;
  onCellTap: (cell: string) => void;
}

/** Tamanho da casa com zoom (toque confortável); só aparece quando as casas ficam menores que isso. */
const ZOOM_CELL = 40;
/** Vão entre as casas e espessura da moldura de madeira (iguais ao builder.css). */
const GAP = 2;
const FRAME = 9;

/** Tabuleiro do Construtor: começa com uma letra no centro e cresce com as jogadas. */
export function BuilderBoard({
  board,
  pending,
  lastCells,
  validCells,
  invalidCells,
  hints,
  mine,
  selected,
  letterDrag,
  onCellTap,
}: Props) {
  const area = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const [height, setHeight] = useState(340);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.clientWidth || 340);
      setHeight(el.clientHeight || 340);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = board.size;
  // grade: n casas + (n − 1) vãos de GAP px + a moldura (FRAME px de cada lado)
  const fit = Math.max(
    18,
    Math.floor(
      (Math.min(width, (height || width) - 14) - 2 * FRAME - (n - 1) * GAP) / n,
    ),
  );
  // 7×7 e 9×9 cabem com casas boas; o zoom só aparece em tela muito baixa (ou partida antiga 11/13)
  const canZoom = fit < 30;
  const cell = zoom && canZoom ? ZOOM_CELL : fit;
  // com zoom, centraliza a área perto do meio (onde a partida começa)
  useEffect(() => {
    const el = area.current;
    if (!el || !zoom) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [zoom]);
  const cells = [];
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const k = cellKey(r, c);
      const fixed = board.tiles[k];
      const mineTile = pending[k];
      const tile = fixed ?? mineTile;
      const prem = !fixed ? board.premiums[k] : undefined;
      const cls = [
        "wb-cell",
        fixed ? "fixed" : mineTile ? "pending" : "empty",
        prem ? `prem prem-${prem}` : "",
        fixed && lastCells.includes(k) ? "last" : "",
        mineTile && invalidCells.has(k) ? "bad" : "",
        mineTile && !invalidCells.has(k) && validCells.has(k) ? "good" : "",
        fixed && invalidCells.has(k) ? "bad-fixed" : "",
        fixed && !invalidCells.has(k) && validCells.has(k) ? "good-fixed" : "",
        !tile && hints.has(k) ? "hint" : "",
        !tile && selected && mine ? "can-drop" : "",
        mineTile && letterDrag.drag?.tileId === mineTile.id
          ? "drag-source"
          : "",
      ]
        .filter(Boolean)
        .join(" ");
      const what = tile ? tile.letter : prem ? BT.premium[prem] : BT.empty;
      cells.push(
        <button
          key={k}
          type="button"
          className={cls}
          data-cell={k}
          aria-label={BT.cell(r + 1, c + 1, what)}
          {...(mine && mineTile
            ? letterDrag.bind(mineTile.id, mineTile.letter)
            : {})}
          onClick={(event) => {
            if (!letterDrag.clickAllowed(event.detail === 0)) return;
            onCellTap(k);
          }}
        >
          {tile ? (
            <>
              <span className="wb-letter">{tile.letter}</span>
              <small className="wb-points">{tile.points}</small>
            </>
          ) : prem ? (
            <em className="wb-prem">{prem}</em>
          ) : null}
        </button>,
      );
    }
  return (
    <div className="wb-board-wrap">
      <div
        className={`wb-board-area ${zoom && canZoom ? "zoomed" : ""}`}
        ref={area}
      >
        <div
          className="wb-board"
          style={
            {
              "--cell": `${cell}px`,
              gridTemplateColumns: `repeat(${n}, ${cell}px)`,
              gridTemplateRows: `repeat(${n}, ${cell}px)`,
            } as CSSProperties
          }
        >
          {cells}
          <span className="wb-board-badge" aria-hidden="true">
            <BookOpen />
          </span>
        </div>
      </div>
      {canZoom && (
        <button
          type="button"
          className="round-button wb-zoom"
          aria-label={zoom ? BT.zoomOut : BT.zoomIn}
          aria-pressed={zoom}
          onClick={() => setZoom((z) => !z)}
        >
          {zoom ? <ZoomOut /> : <ZoomIn />}
        </button>
      )}
    </div>
  );
}
