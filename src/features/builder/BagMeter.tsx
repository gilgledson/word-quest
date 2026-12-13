import { BT } from "../../i18n/builder";

/** Quando o saco começa a "acabar" (destaque visual). */
export const BAG_LOW = 10;

/**
 * Saco de letras: ícone de saco de pano com pecinhas, quantas letras restam e uma barra de progresso
 * da partida. Com o saco vazio, avisa a fase final (a partida continua com as mãos).
 */
export function BagMeter({
  left,
  total,
  finalPhase,
}: {
  left: number;
  total: number;
  finalPhase: boolean;
}) {
  const pct = total ? Math.round((100 * left) / total) : 0;
  const state = left === 0 ? "empty" : left <= BAG_LOW ? "low" : "ok";
  const text =
    left === 0
      ? finalPhase
        ? BT.finalPhaseLine
        : BT.bagEmpty
      : left <= BAG_LOW
        ? BT.bagLast(left)
        : BT.bagLeft(left);
  return (
    <div
      className={`wb-bag ${state}`}
      role="status"
      aria-label={`${BT.bagLabel(left, total)}. ${text}`}
    >
      <svg className="wb-bag-icon" viewBox="0 0 40 40" aria-hidden="true">
        <path
          d="M12 12c-1-3 2-6 8-6s9 3 8 6l-2 2c5 3 8 9 8 14 0 6-6 9-14 9S6 34 6 28c0-5 3-11 8-14z"
          fill="#d9a35c"
          stroke="#8a5a1f"
          strokeWidth="2"
        />
        <path
          d="M13 13c4 2 10 2 14 0"
          fill="none"
          stroke="#8a5a1f"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <rect
          x="11"
          y="22"
          width="8"
          height="8"
          rx="1.5"
          fill="#fff4d6"
          stroke="#b8893f"
        />
        <rect
          x="21"
          y="24"
          width="8"
          height="8"
          rx="1.5"
          fill="#fff4d6"
          stroke="#b8893f"
        />
        <text
          x="15"
          y="28.5"
          fontSize="6"
          fontWeight="900"
          textAnchor="middle"
          fill="#5d3f12"
        >
          A
        </text>
        <text
          x="25"
          y="30.5"
          fontSize="6"
          fontWeight="900"
          textAnchor="middle"
          fill="#5d3f12"
        >
          Z
        </text>
      </svg>
      <div className="wb-bag-body">
        <span className="wb-bag-text">{text}</span>
        <span className="wb-bag-bar" aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </span>
      </div>
      <b className="wb-bag-count" aria-hidden="true">
        {left}/{total}
      </b>
    </div>
  );
}
