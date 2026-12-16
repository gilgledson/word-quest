import { BOARD_SIZES, type BoardSize } from "../game/online";
import { onlineText as T } from "../i18n/online";

/**
 * Escolha do tamanho do tabuleiro do duelo: ícone, tamanho, ritmo e duração de cada um. Os ícones
 * (public/art/tabuleiros, gerados no ChatGPT) estão na mesma escala: o 8×10 aparece maior que o 6×6.
 */
export function BoardSizePicker({
  value,
  onChange,
  only,
  compact,
}: {
  value: BoardSize;
  onChange: (size: BoardSize) => void;
  /** Só estes tamanhos (os temas da IA têm 6×6 e 7×7). */
  only?: readonly BoardSize[];
  /** Só os chips com o tamanho (tela Criar partida); nome e duração ficam no aria-label. */
  compact?: boolean;
}) {
  return (
    <>
      <h2 id="escolha-tamanho" aria-hidden={compact || undefined}>
        {compact ? T.boardTitle : T.boardSizeTitle}
      </h2>
      <div
        className={compact ? "board-sizes compact" : "board-sizes"}
        role="radiogroup"
        {...(compact
          ? { "aria-label": T.boardSizeTitle }
          : { "aria-labelledby": "escolha-tamanho" })}
      >
        {BOARD_SIZES.filter((s) => !only || only.includes(s.id)).map((s) => {
          const label = `${s.cols}×${s.rows}`;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={value === s.id}
              aria-label={T.sizeAria(label, s.nome, s.tempo)}
              className={value === s.id ? "selected" : ""}
              onClick={() => onChange(s.id)}
            >
              {!compact && (
                <img
                  className="board-size-icon"
                  src={`/art/tabuleiros/${s.id}.webp`}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                />
              )}
              <b>{label}</b>
              {!compact && (
                <>
                  <span className="board-size-name">{s.nome}</span>
                  <small>{s.tempo}</small>
                </>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}
