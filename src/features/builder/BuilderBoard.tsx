import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cssUrl } from "../../services/platform";
import { ZoomIn, ZoomOut } from "lucide-react";
import { cellKey } from "../../game/builder/board";
import type { Board, Tile } from "../../game/builder/types";
import type { useLetterDrag } from "../../hooks/useLetterDrag";
import { BT } from "../../i18n/builder";

interface Props {
  board: Board;
  /** Índice do jogador desta tela: as peças dele em azul, as do rival em roxo (como nas Cruzadas). */
  me?: number;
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
  /** Arte da moldura do tabuleiro comprado na loja (game/boards); sem ela, a grade de sempre. */
  boardFrame?: string;
}

/** Tamanho da casa com zoom (toque confortável). */
const ZOOM_CELL = 40;
/** Espaço em volta da grade: borda (2 px de cada lado) + aro creme (6 px), ou a moldura comprada. */
const PLAIN_EDGE = 10;
const FRAME_EDGE = 24;

/**
 * Tabuleiro do Construtor no MESMO formato do tabuleiro das palavras cruzadas (puzzle/Board.tsx):
 * casas quadradas encostadas com a linha da grade, as mesmas classes (`board`, `cell letter`,
 * `pending`, `correct`, `last-bot`, `mult`) e a moldura do tabuleiro comprado. Começa com uma letra
 * no centro e cresce com as jogadas.
 */
export function BuilderBoard({
  board,
  me,
  pending,
  lastCells,
  validCells,
  invalidCells,
  hints,
  mine,
  selected,
  letterDrag,
  onCellTap,
  boardFrame,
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
  const edge = 2 * (boardFrame ? FRAME_EDGE : PLAIN_EDGE);
  const fit = Math.max(
    18,
    Math.floor((Math.min(width, height || width) - edge) / n),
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
        "cell letter",
        fixed ? "correct" : "",
        fixed?.by !== undefined && me !== undefined
          ? fixed.by === me
            ? "owner-p"
            : "owner-ai"
          : "",
        mineTile ? "pending" : "",
        prem ? `mult mult-${prem[0]}${tile ? " filled" : ""}` : "",
        fixed && lastCells.includes(k) ? "last-bot" : "",
        mineTile && invalidCells.has(k) ? "wb-bad" : "",
        mineTile && !invalidCells.has(k) && validCells.has(k) ? "wb-good" : "",
        fixed && invalidCells.has(k) ? "wb-bad-fixed" : "",
        !tile && hints.has(k) ? "wb-hint" : "",
        !tile && selected && mine ? "wb-can-drop" : "",
        mineTile && letterDrag.drag?.tileId === mineTile.id
          ? "drag-source"
          : "",
      ]
        .filter(Boolean)
        .join(" ");
      const owner =
        fixed?.by === undefined || me === undefined
          ? ""
          : fixed.by === me
            ? `, ${BT.pieceMine}`
            : `, ${BT.pieceRival}`;
      const what = tile
        ? tile.letter + owner
        : prem
          ? BT.premium[prem]
          : BT.empty;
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
          {tile && tile.letter}
          {tile && <small className="wb-points">{tile.points}</small>}
          {prem && (
            <em className="mult-tag" aria-hidden="true">
              {prem}
            </em>
          )}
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
          className={`board-wrap ${boardFrame ? "framed" : ""}`}
          style={
            boardFrame
              ? ({ "--board-frame": cssUrl(boardFrame) } as CSSProperties)
              : undefined
          }
        >
          <div
            className="board wb-board"
            style={
              {
                "--cell": `${cell}px`,
                gridTemplateColumns: `repeat(${n}, ${cell}px)`,
                gridTemplateRows: `repeat(${n}, ${cell}px)`,
              } as CSSProperties
            }
          >
            {cells}
          </div>
          {boardFrame && <i className="board-frame-art" aria-hidden="true" />}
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
