import { useEffect, useState } from "react";
import { MessageCircleHeart } from "lucide-react";
import { onlineText as T } from "../i18n/online";
import { onlineBackend, type TeamMessage } from "../services/online";
import { track } from "../services/telemetry";
import { useInbox } from "./inbox";

/**
 * Mensagens da equipe no painel do sino (ex.: resposta a uma sugestão). Aparecem no topo, com o
 * texto inteiro; "Entendi" apaga a mensagem do servidor. Mede `team_message_shown` uma vez por
 * mensagem e `team_message_ok` ao fechar.
 */
export function TeamMessageList() {
  const team = useInbox((s) => s.team);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    team.forEach((m) => {
      if (shown.has(m.id)) return;
      shown.add(m.id);
      track("team_message_shown", { id: m.id.slice(0, 40) });
    });
  }, [team]);
  const ok = async (m: TeamMessage) => {
    setBusy(m.id);
    try {
      const backend = await onlineBackend();
      await backend.dismissTeamMessage?.(m.id);
      track("team_message_ok", { id: m.id.slice(0, 40) });
      useInbox.setState((s) => ({ team: s.team.filter((x) => x.id !== m.id) }));
    } catch {
      /* Sem internet: a mensagem fica para fechar depois. */
    } finally {
      setBusy("");
    }
  };
  if (!team.length) return null;
  return (
    <ul className="team-messages" aria-label={T.teamFrom}>
      {team.map((m) => (
        <li key={m.id} className="team-message">
          <p className="team-message-from">
            <MessageCircleHeart size={18} aria-hidden="true" /> {T.teamFrom}
          </p>
          <h3>{m.title}</h3>
          <p className="team-message-body">{m.body}</p>
          <button
            type="button"
            className="button primary"
            disabled={busy === m.id}
            onClick={() => void ok(m)}
          >
            {T.teamOk}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Mensagens já medidas nesta abertura do app (o painel abre e fecha várias vezes). */
const shown = new Set<string>();
