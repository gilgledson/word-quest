import { useEffect, useState } from "react";
import { MessageCircleHeart } from "lucide-react";
import { motion } from "motion/react";
import { today } from "../data/catalog";
import { rewardOf } from "../game/loginReward";
import { seasonGiftDue } from "../game/gifts";
import { feedbackT as t } from "../i18n/screens";
import {
  FEEDBACK_MAX_CHARS,
  FEEDBACK_MIN_CHARS,
  feedbackDue,
  feedbackRow,
  sendFeedback,
  sentToday,
  type FeedbackSource,
} from "../services/feedback";
import { remindersSupported } from "../services/reminders";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { useLeague } from "./League";

/**
 * Janela da caixa de sugestões: texto livre, enviar ou "Agora não". Depois de enviar, agradece.
 */
export function FeedbackDialog({
  source,
  onClose,
}: {
  source: FeedbackSource;
  onClose: () => void;
}) {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const [text, setText] = useState("");
  const [stage, setStage] = useState<"write" | "sending" | "error" | "done">(
    () => (sentToday(player) ? "done" : "write"),
  );
  const [already] = useState(() => sentToday(player));
  const ready = text.trim().length >= FEEDBACK_MIN_CHARS;
  const submit = async () => {
    if (!ready || stage === "sending") return;
    setStage("sending");
    const p = usePlayer.getState().player;
    try {
      await sendFeedback(feedbackRow(p, text, source));
      update((q) => ({ ...q, feedbackSent: new Date().toISOString() }));
      track("feedback_sent", { source, chars: text.trim().length });
      setStage("done");
    } catch {
      track("feedback_failed", { source });
      setStage("error");
    }
  };
  const later = () => {
    if (stage !== "done") track("feedback_dismissed", { source });
    onClose();
  };
  return (
    <div className="swap-backdrop result-backdrop feedback-backdrop">
      <motion.div
        className="swap-dialog result-dialog feedback-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t.label}
        initial={player.animations ? { opacity: 0, scale: 0.85, y: 16 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      >
        <span className="result-rays" aria-hidden="true" />
        <span className="feedback-icon" aria-hidden="true">
          <MessageCircleHeart size={40} strokeWidth={2.2} />
        </span>
        {stage === "done" ? (
          <>
            <h2>{t.thanksTitle}</h2>
            <p className="daily-sub">{already ? t.sentToday : t.thanksText}</p>
            <button
              type="button"
              className="button primary daily-claim"
              autoFocus
              onClick={onClose}
            >
              {t.close}
            </button>
          </>
        ) : (
          <>
            <h2>{t.title}</h2>
            <p className="daily-sub">
              {source === "home" ? t.text : t.textSettings}
            </p>
            <label className="sr-only" htmlFor="feedback-text">
              {t.field}
            </label>
            <textarea
              id="feedback-text"
              className="feedback-text"
              value={text}
              maxLength={FEEDBACK_MAX_CHARS}
              rows={4}
              placeholder={t.placeholder}
              onChange={(e) => {
                setText(e.target.value);
                if (stage === "error") setStage("write");
              }}
            />
            <p className="feedback-note">
              {stage === "error" ? (
                <span role="alert" className="feedback-error">
                  {t.error}
                </span>
              ) : (
                t.privacy
              )}
            </p>
            <button
              type="button"
              className="button primary daily-claim"
              disabled={!ready || stage === "sending"}
              onClick={() => void submit()}
            >
              {stage === "sending" ? t.sending : t.send}
            </button>
            <button type="button" className="reminder-later" onClick={later}>
              {t.later}
            </button>
          </>
        )}
      </motion.div>
    </div>
  );
}

/**
 * Pedido de sugestões na tela inicial, para os jogadores fiéis (ver `feedbackDue`). Só aparece se
 * já era a hora quando a tela abriu (nunca logo depois da recompensa diária, na mesma visita) e
 * nenhuma outra janela da tela inicial está na frente.
 */
export function FeedbackFlow() {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const leagueResult = useLeague((s) => s.result);
  const [due] = useState(
    () =>
      rewardOf(player.loginReward, today()).claimed &&
      !(remindersSupported() && player.reminders === undefined) &&
      !seasonGiftDue(player) &&
      feedbackDue(player),
  );
  const [open, setOpen] = useState(false);
  const show = due && !leagueResult;
  useEffect(() => {
    if (!show || open) return;
    setOpen(true);
    update((p) => ({
      ...p,
      feedbackAsks: [...(p.feedbackAsks ?? []), new Date().toISOString()],
    }));
    track("feedback_asked", { asks: (player.feedbackAsks?.length ?? 0) + 1 });
  }, [show, open, update, player.feedbackAsks]);
  const [closed, setClosed] = useState(false);
  if (!open || closed) return null;
  return <FeedbackDialog source="home" onClose={() => setClosed(true)} />;
}
