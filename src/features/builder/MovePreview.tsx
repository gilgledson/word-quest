import type { MoveAnalysis } from "../../game/builder/words";
import { BT } from "../../i18n/builder";

/**
 * Prévia da jogada em montagem: as palavras formadas (verde = existe, vermelho = não existe) e a
 * pontuação total quando a jogada inteira vale. Letras soltas no meio da montagem não são erro.
 */
export function MovePreview({
  analysis,
  count,
}: {
  analysis: MoveAnalysis | null;
  count: number;
}) {
  if (!analysis || !count)
    return (
      <p className="wb-preview idle">
        <span>{BT.placeHint}</span>
      </p>
    );
  const good = analysis.words.filter((w) => w.valid);
  const bad = analysis.words.filter((w) => !w.valid);
  if (!analysis.error)
    return (
      <p className="wb-preview ok" aria-live="polite">
        <span className="wb-words">
          {good.map((w) => (
            <b key={w.key} className="ok">
              {w.text}
            </b>
          ))}
        </span>
        {/* compacto, como na referência: "+17 · combo +5" (o verde dos chips já diz que vale) */}
        <span>
          <strong>+{analysis.score}</strong>
          {analysis.bonus > 0 && <em> · {BT.fullRack(analysis.bonus)}</em>}
          {(analysis.combo ?? 0) > 0 && (
            <em className="wb-combo"> · {BT.comboShort(analysis.combo!)}</em>
          )}
        </span>
      </p>
    );
  return (
    <p className="wb-preview bad" aria-live="polite">
      {analysis.words.length > 0 && (
        <span className="wb-words">
          {analysis.words.map((w) => (
            <b key={w.key} className={w.valid ? "ok" : "no"}>
              {w.text}
            </b>
          ))}
        </span>
      )}
      <span>
        {analysis.error === "invalid_word" ? (
          <>
            <strong>
              {bad.length > 1
                ? BT.invalidMany(bad.map((w) => w.text).join(", "))
                : BT.invalid}
            </strong>{" "}
            · {BT.checkLetters}
          </>
        ) : (
          (BT.errors[analysis.error] ?? BT.checkLetters)
        )}
      </span>
    </p>
  );
}
