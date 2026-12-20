import { useEffect, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { normalize, type PuzzleWord } from "../../game/crossword-engine";
import { wideT } from "../../i18n/wide";

interface Props {
  words: PuzzleWord[];
  selected: string;
  solved: Set<string>;
  /** Grade deitada: o que era horizontal aparece na vertical. */
  rotated: boolean;
  onChoose: (wordId: string) => void;
}

/**
 * Web em tela larga: lista das pistas ao lado do tabuleiro, em duas abas (horizontais e verticais).
 * Tocar numa pista faz o mesmo que tocar na casa da pista na grade.
 */
export function ClueList({
  words,
  selected,
  solved,
  rotated,
  onChoose,
}: Props) {
  const across = (w: PuzzleWord) => (w.direction === "horizontal") !== rotated;
  const lists = {
    across: words.filter(across),
    down: words.filter((w) => !across(w)),
  };
  const current = words.find((w) => w.id === selected);
  const [tab, setTab] = useState<"across" | "down">("across");
  // A aba acompanha a pista escolhida na grade.
  useEffect(() => {
    if (current) setTab(across(current) ? "across" : "down");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, rotated]);
  const list = lists[tab];
  return (
    <section className="clue-list" aria-label={wideT.cluesLabel}>
      <div className="clue-tabs" role="tablist">
        {(["across", "down"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? "active" : ""}
            onClick={() => setTab(k)}
          >
            {k === "across"
              ? wideT.acrossTab(lists.across.length)
              : wideT.downTab(lists.down.length)}
          </button>
        ))}
      </div>
      <ol className="clue-items">
        {list.map((w, i) => {
          const done = solved.has(w.id);
          return (
            <li key={w.id}>
              <button
                type="button"
                className={`${w.id === selected ? "active" : ""} ${done ? "done" : ""}`}
                aria-current={w.id === selected ? "true" : undefined}
                onClick={() => onChoose(w.id)}
              >
                <b>{i + 1}.</b>
                <span>
                  {w.clue} <small>({normalize(w.answer).length})</small>
                </span>
                {done ? (
                  <Check aria-label={wideT.clueDone} />
                ) : (
                  <ChevronRight aria-hidden="true" />
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
