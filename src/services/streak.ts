import { today } from "../data/catalog";
import { countPlay } from "../game/streak";
import { usePlayer } from "../stores/player";
import { coinSource } from "./coinFlow";
import { setUserProperty, track } from "./telemetry";

/**
 * Conta a partida terminada na sequência de dias (fora do tutorial) e mede o que aconteceu: dia
 * novo, protetor usado, sequência perdida e marco alcançado (as moedas do marco já entram aqui).
 */
export function noteStreakPlay() {
  const date = today();
  const { player, update } = usePlayer.getState();
  const { event } = countPlay(player, date);
  if (event.kind === "same") return;
  if (event.milestone) coinSource("sequencia");
  update((p) => countPlay(p, date).player);
  track("streak_extended", { count: event.count });
  if (event.freezeUsed) track("streak_freeze_used", { count: event.count });
  if (event.lost) track("streak_lost", { lost: event.lost });
  if (event.milestone)
    track("streak_milestone", {
      days: event.milestone.days,
      coins: event.milestone.coins,
    });
  setUserProperty("streak", streakBucket(event.count));
}

/** Faixa da sequência para a propriedade do usuário (1, 2, 3-6, 7-13, 14-29, 30+). */
export function streakBucket(n: number) {
  if (n <= 2) return String(n);
  if (n < 7) return "3-6";
  if (n < 14) return "7-13";
  if (n < 30) return "14-29";
  return "30+";
}
