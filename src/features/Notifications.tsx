import { CLARITY_MASK } from "../services/clarity";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Bell, BellRing, Check, X } from "lucide-react";
import { enableDuelPush, pushState, type PushState } from "../services/push";
import { onlineText as T } from "../i18n/online";
import { track } from "../services/telemetry";
import { GiftList } from "./Gifts";
import { TeamMessageList } from "./TeamMessages";
import {
  InboxFace,
  InboxList,
  markFriendsSeen,
  useInbox,
  useInboxCount,
  useInboxEnabled,
  useNewFriends,
} from "./inbox";

/**
 * Sino do topo (referência: docs/referencias/perfil-jogador/notificacoes-chatgpt.png): o número
 * vermelho conta desafios, pedidos de amizade e amigos novos; tocar abre o painel "Notificações".
 */
export function NotificationsButton() {
  const enabled = useInboxEnabled();
  const count = useInboxCount();
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
  return (
    <>
      <button
        type="button"
        className="bell-button"
        aria-label={count ? T.notificationsCount(count) : T.notifications}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((o) => !o);
          if (!open) track("notifications_open", { count });
        }}
      >
        <Bell aria-hidden="true" />
        {count > 0 && (
          <span className="bell-badge" aria-hidden="true">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>
      {open && <NotificationsPanel onClose={() => setOpen(false)} />}
    </>
  );
}

/** O painel aberto pelo sino. Fechar marca os amigos novos como vistos. */
export function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const fresh = useNewFriends();
  const hasWaiting = useInbox(
    (s) =>
      s.challenges.length > 0 ||
      s.requests.length > 0 ||
      s.gifts.length > 0 ||
      s.team.length > 0,
  );
  // Os amigos novos que estavam na tela quando o painel abriu continuam até ele fechar.
  const [accepted] = useState(fresh);
  const close = () => {
    markFriendsSeen(useInbox.getState().friends.map((f) => f.uid));
    onClose();
  };
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => panel.current?.focus(), []);
  // Fora do topo (que tem a sua própria camada): o painel fica por cima de toda a tela.
  return createPortal(
    <div
      className="notif-backdrop"
      onClick={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => e.key === "Escape" && close()}
    >
      <div
        ref={panel}
        className="notif-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notif-title"
        tabIndex={-1}
      >
        <div className="notif-head">
          <h2 id="notif-title">{T.notifications}</h2>
          <button
            type="button"
            className="notif-close"
            aria-label={T.closeNotifications}
            onClick={close}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <TeamMessageList />
        <PushOffer />
        <GiftList />
        <InboxList />
        {accepted.length > 0 && (
          <ul className="inbox-list">
            {accepted.map((f) => (
              <li key={f.uid} className="inbox-row info">
                <InboxFace avatar={f.avatar} frame={f.frame} />
                <span
                  className="inbox-who"
                  aria-label={T.friendAccepted(f.name)}
                >
                  <b {...CLARITY_MASK}>{f.name}</b>
                  <small>{T.friendAcceptedVerb}</small>
                </span>
                <span className="inbox-done" aria-hidden="true">
                  <Check size={20} />
                </span>
              </li>
            ))}
          </ul>
        )}
        {!hasWaiting && !accepted.length && (
          <p className="notif-empty">{T.noNotifications}</p>
        )}
        <Link
          className="notif-friends"
          to="/profile?aba=amigos"
          onClick={close}
        >
          {T.seeFriends}
        </Link>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Convite para ligar os avisos no celular (só no app, enquanto a permissão não foi dada). Sem isso,
 * quem nunca entrou num duelo online não tinha onde ligar.
 */
function PushOffer() {
  const [state, setState] = useState<PushState>();
  useEffect(() => {
    let alive = true;
    void pushState().then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, []);
  if (state !== "prompt" && state !== "denied") return null;
  if (state === "denied")
    return <p className="notif-push blocked">{T.pushBlocked}</p>;
  return (
    <div className="notif-push">
      <p>{T.pushOffer}</p>
      <button
        type="button"
        className="button primary"
        onClick={() => {
          track("push_offer_tap");
          void enableDuelPush({ ask: true }).then(pushState).then(setState);
        }}
      >
        <BellRing size={18} aria-hidden="true" /> {T.pushEnable}
      </button>
    </div>
  );
}
