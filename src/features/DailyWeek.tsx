import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { locale } from "../i18n";
import { dailyT } from "../i18n/screens";

const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Faixa da semana do desafio diário (domingo a sábado), com o mês no topo e
 * setas para ver semanas passadas. Não passa da semana de hoje.
 */
export function DailyWeek({ date, won }: { date: string; won: string[] }) {
  const [week, setWeek] = useState(0);
  const [year, month, day] = date.split("-").map(Number);
  const now = new Date(year, month - 1, day);
  const first = new Date(year, month - 1, day - now.getDay() + week * 7);
  const days = Array.from(
    { length: 7 },
    (_, i) =>
      new Date(first.getFullYear(), first.getMonth(), first.getDate() + i),
  );
  // O mês da semana é o da quarta-feira (o meio da semana).
  const title = new Intl.DateTimeFormat(locale(), { month: "long" })
    .format(days[3])
    .replace(/^./, (c) => c.toUpperCase());
  return (
    <div className="week">
      <div className="week-head">
        <button
          type="button"
          className="week-arrow"
          aria-label={dailyT.prevWeek}
          onClick={() => setWeek((w) => w - 1)}
        >
          <ChevronLeft size={22} />
        </button>
        <h2>{title}</h2>
        <button
          type="button"
          className="week-arrow"
          aria-label={dailyT.nextWeek}
          disabled={week >= 0}
          onClick={() => setWeek((w) => Math.min(0, w + 1))}
        >
          <ChevronRight size={22} />
        </button>
      </div>
      <ol className="week-days">
        {days.map((d, i) => {
          const iso = isoOf(d);
          const done = won.includes(iso);
          const state =
            iso === date
              ? "today"
              : iso > date
                ? "future"
                : done
                  ? "done"
                  : "missed";
          return (
            <li key={iso}>
              <b aria-hidden="true">{dailyT.weekdays[i]}</b>
              <span
                className={`${state}${done ? " done" : ""}`}
                role="img"
                aria-label={dailyT.day(
                  d.getDate(),
                  done
                    ? dailyT.dayDone
                    : state === "today"
                      ? dailyT.dayToday
                      : state === "future"
                        ? dailyT.dayFuture
                        : dailyT.dayMissed,
                )}
              >
                {d.getDate()}
                {done && (
                  <i className="week-check" aria-hidden="true">
                    <Check size={12} strokeWidth={4} />
                  </i>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
