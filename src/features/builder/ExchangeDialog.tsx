import { motion } from "motion/react";
import type { Tile } from "../../game/builder/types";
import { BT } from "../../i18n/builder";

/** Escolher as letras que voltam para o saco (gasta a vez; o total de peças não muda). */
export function ExchangeDialog({
  rack,
  selected,
  bagCount,
  animated,
  onToggle,
  onCancel,
  onConfirm,
}: {
  rack: Tile[];
  selected: string[];
  bagCount: number;
  animated: boolean;
  onToggle: (id: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const tooMany = selected.length > bagCount;
  return (
    <motion.div
      className="swap-backdrop"
      initial={animated ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <div
        className="swap-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wb-exchange-title"
      >
        <h2 id="wb-exchange-title">{BT.exchangeTitle}</h2>
        <p>{BT.exchangeText}</p>
        <div className="swap-tiles">
          {rack.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={selected.includes(t.id)}
              className={selected.includes(t.id) ? "selected" : ""}
              onClick={() => onToggle(t.id)}
            >
              {t.letter}
            </button>
          ))}
        </div>
        {(tooMany || bagCount < rack.length) && (
          <p className="wb-exchange-note">{BT.exchangeNoBag(bagCount)}</p>
        )}
        <div className="wb-dialog-actions">
          <button type="button" className="button" onClick={onCancel}>
            {BT.cancel}
          </button>
          <button
            type="button"
            className="button primary"
            disabled={!selected.length || tooMany}
            onClick={onConfirm}
          >
            {BT.exchangeN(selected.length)}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
