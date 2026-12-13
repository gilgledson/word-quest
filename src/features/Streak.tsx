import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, Flame, Shield } from "lucide-react";
import { motion } from "motion/react";
import { create } from "zustand";
import { CoinIcon } from "../components/CoinIcon";
import { today } from "../data/catalog";
import { isPlayPath } from "../game/routes";
import {
  celebrationDue,
  markSeen,
  milestoneAt,
  nextMilestone,
  streakOf,
  weekOf,
} from "../game/streak";
import { usePlayer } from "../stores/player";
import { playSfx } from "../services/sound";
import { buzz } from "../services/haptics";
import { track } from "../services/telemetry";
import { streakT as t } from "../i18n/screens";

/** Janela da sequência: aberta pelo 🔥 do topo (informação) ou sozinha depois do dia que contou. */
const useStreakUi = create<{ open: "info" | "celebrate" | null }>(() => ({
  open: null,
}));

/** Abre a janela da sequência (toque no 🔥 do topo). */
export function openStreak() {
  useStreakUi.setState({ open: "info" });
  const s = usePlayer.getState().player.streak;
  track("streak_open", { count: streakOf(s, today()).count });
}

/** Fecha a janela da sequência (sem marcar a comemoração como vista). */
export const closeStreak = () => useStreakUi.setState({ open: null });

/** O 🔥 com os dias seguidos, ao lado das moedas. Apagado enquanto hoje ainda não contou. */
export function StreakButton() {
  const streak = usePlayer((s) => s.player.streak);
  const tutorialDone = usePlayer((s) => s.player.tutorialDone);
  if (!tutorialDone) return null;
  const { count, doneToday } = streakOf(streak, today());
  return (
    <button
      type="button"
      className={`wallet-streak ${doneToday ? "lit" : "unlit"}`}
      aria-label={t.pill(count, doneToday)}
      onClick={openStreak}
    >
      <Flame aria-hidden="true" />
      {count}
    </button>
  );
}

/**
 * Mostra a janela da sequência: pelo toque no 🔥 e, sozinha, na primeira tela fora da partida
 * depois que o dia contou (uma vez por número novo).
 */
export function StreakHost() {
  const open = useStreakUi((s) => s.open);
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const date = today();
  const due = celebrationDue(player.streak, date) && !isPlayPath(pathname);
  useEffect(() => {
    if (!due || open) return;
    // Espera as outras janelas (resultado, liga, recompensa diária, Plus) saírem, para não abrir
    // uma em cima da outra; desiste depois de ~1 min e tenta na próxima vez que mudar de tela.
    let tries = 0;
    const id = window.setInterval(() => {
      if (++tries > 120) return window.clearInterval(id);
      if (document.querySelector('[aria-modal="true"]')) return;
      window.clearInterval(id);
      useStreakUi.setState({ open: "celebrate" });
      const p = usePlayer.getState().player;
      playSfx(p.sound, "win");
      buzz(p.vibration, "win");
    }, 500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez por comemoração e tela
  }, [due, pathname]);
  if (!open) return null;
  const celebrate = open === "celebrate";
  const s = player.streak;
  const { count, doneToday, freezes } = streakOf(s, date);
  const week = weekOf(s, date);
  const reached = celebrate && doneToday ? milestoneAt(count) : undefined;
  const next = nextMilestone(count);
  const saved = celebrate && s?.saved === date;
  const close = (play?: boolean) => {
    if (celebrate) update((p) => markSeen(p));
    closeStreak();
    if (play) navigate("/");
  };
  const animated = player.animations;
  return (
    <div className="swap-backdrop result-backdrop streak-backdrop">
      <motion.div
        className={`swap-dialog result-dialog streak-dialog ${doneToday ? "lit" : "unlit"}`}
        role="dialog"
        aria-modal="true"
        aria-label={t.title}
        initial={animated ? { opacity: 0, scale: 0.85, y: 16 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      >
        <span className="result-rays" aria-hidden="true" />
        <motion.span
          className="streak-flame"
          aria-hidden="true"
          initial={animated && celebrate ? { scale: 0.4, rotate: -12 } : false}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 12 }}
        >
          <Flame />
          <b>{count}</b>
        </motion.span>
        <h2>{celebrate ? t.celebrate(count) : t.title}</h2>
        {!celebrate && <p className="streak-count">{t.count(count)}</p>}
        {saved && (
          <p className="streak-note saved">
            <Shield aria-hidden="true" />
            {t.freezeUsed}
          </p>
        )}
        <ol className="streak-week">
          {week.map((d) => {
            const name =
              t.week[new Date(`${d.date}T12:00:00Z`).getUTCDay()] ?? "";
            return (
              <li
                key={d.date}
                className={`${d.done ? "done" : ""} ${d.today ? "today" : ""}`}
                aria-label={d.done ? t.dayDone(name) : t.dayMissed(name)}
              >
                <span className="streak-day-name">{name}</span>
                <span className="streak-day-mark">
                  {d.done ? (
                    <Check strokeWidth={3.5} aria-hidden="true" />
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
        {reached && (
          <p className="streak-reward" role="status">
            <CoinIcon size={22} />
            <span>
              {t.milestone(reached.days, reached.coins)}
              {reached.freezes ? ` ${t.milestoneFreeze}` : ""}
            </span>
          </p>
        )}
        <p className="daily-sub streak-sub">
          {doneToday ? t.keep : count > 0 ? t.todo : t.start}
        </p>
        <p className="streak-next">{t.next(next.days - count, next.coins)}</p>
        <p className="streak-meta">
          <span>
            <Shield aria-hidden="true" />
            {t.freezes(freezes)}
          </span>
          {s?.best ? <span>{t.best(s.best)}</span> : null}
        </p>
        <p className="streak-freeze-info">{t.freezeInfo}</p>
        {doneToday ? (
          <button
            type="button"
            className="button primary daily-claim"
            autoFocus
            onClick={() => close()}
          >
            {t.ok}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="button primary daily-claim"
              autoFocus
              onClick={() => close(true)}
            >
              {t.play}
            </button>
            <button
              type="button"
              className="reminder-later"
              onClick={() => close()}
            >
              {t.ok}
            </button>
          </>
        )}
      </motion.div>
    </div>
  );
}
