import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { today } from "../../data/catalog";
import { tomorrowCoins } from "../../game/loginReward";
import { dailyRewardT } from "../../i18n/screens";
import {
  askReminderPermission,
  remindersSupported,
} from "../../services/reminders";
import { track } from "../../services/telemetry";
import { usePlayer } from "../../stores/player";

/**
 * "Volte amanhã!" no resultado da vitória (25/12/2026). O lembrete das 18h30 só era oferecido depois
 * da recompensa diária, na tela inicial, e quem jogava a fase 1, seguia para a 2 e saía nunca o via:
 * de 18 a 24/12, 9 pessoas abriram o jogo pelo lembrete. Aqui ele vem com o motivo (as moedas de
 * amanhã e o Desafio do Dia), uma vez só: a resposta fica em `reminders` (a mesma da recompensa
 * diária e dos Ajustes). Só no app Android, onde há notificação local.
 */
export function ReminderNudge() {
  const reminders = usePlayer((s) => s.player.reminders);
  const loginReward = usePlayer((s) => s.player.loginReward);
  const update = usePlayer((s) => s.update);
  // Decide na abertura: depois da resposta o cartão some sem piscar outro estado.
  const [show] = useState(
    () => remindersSupported() && reminders === undefined,
  );
  const [done, setDone] = useState(false);
  const t = dailyRewardT;
  useEffect(() => {
    if (show) track("reminder_ask_shown", { from: "vitoria" });
  }, [show]);
  if (!show || done) return null;
  const coins = tomorrowCoins(loginReward, today());
  const answer = async (wants: boolean) => {
    setDone(true);
    const granted = wants ? await askReminderPermission() : false;
    update((p) => ({ ...p, reminders: granted }));
    if (!wants) track("reminder_declined", { from: "vitoria" });
  };
  return (
    <section className="reminder-nudge" aria-label={t.nudgeTitle}>
      <Bell aria-hidden="true" className="reminder-nudge-bell" />
      <div className="reminder-nudge-copy">
        <strong>{t.nudgeTitle}</strong>
        <span>{t.nudgeText(coins)}</span>
      </div>
      <div className="reminder-nudge-actions">
        <button
          type="button"
          className="button primary"
          onClick={() => void answer(true)}
        >
          {t.reminderYes}
        </button>
        <button
          type="button"
          className="button online-ghost"
          onClick={() => void answer(false)}
        >
          {t.reminderNo}
        </button>
      </div>
    </section>
  );
}
