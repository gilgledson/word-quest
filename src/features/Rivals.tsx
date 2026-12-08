/**
 * Rivais recentes (game/rivals): faixa no card do duelo da tela inicial que abre um bottom sheet com
 * a busca pelo nome e a lista de quem já duelou com o jogador, cada um com Desafiar e Adicionar
 * amigo (o rosto e o nome abrem o perfil). Referência:
 * docs/referencias/rivais-recentes-mensagens-chatgpt.png.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence } from "motion/react";
import {
  BarChart3,
  Check,
  ChevronRight,
  Search,
  Swords,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { BottomSheet } from "../components/BottomSheet";
import { FramedAvatar } from "../components/FrameArt";
import { avatarOf } from "../game/avatars";
import { isFrameId } from "../game/frames";
import { agoOf, recentRivals, type Rival } from "../game/rivals";
import { rivalsText as R } from "../i18n/rivals";
import { CLARITY_MASK } from "../services/clarity";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { befriend, useBond } from "./friendActions";
import { challengeLink } from "./Friends";

function FriendButton({ rival }: { rival: Rival }) {
  const bond = useBond(rival.uid);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (bond === "friend")
    return (
      <span className="rr-friend-badge">
        <UserCheck size={15} aria-hidden="true" /> {R.friend}
      </span>
    );
  if (bond === "sent")
    return (
      <span
        className="rr-add sent"
        role="img"
        aria-label={R.sent}
        title={R.sent}
      >
        <Check size={18} aria-hidden="true" />
      </span>
    );
  return (
    <button
      type="button"
      className={`rr-add${failed ? " failed" : ""}`}
      aria-label={failed ? R.friendFail : R.addFriend(rival.name)}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        setFailed(false);
        void befriend(rival.uid, "rivais")
          .catch(() => setFailed(true))
          .finally(() => setBusy(false));
      }}
    >
      <UserPlus size={18} aria-hidden="true" />
    </button>
  );
}

function RivalRow({ rival }: { rival: Rival }) {
  const ago = agoOf(rival.at);
  const frame = isFrameId(rival.frame) ? rival.frame : undefined;
  return (
    <li className="rr-row">
      <Link
        className="rr-who"
        to={`/jogador/${rival.uid}`}
        aria-label={R.open(rival.name)}
        onClick={() => track("rival_profile")}
      >
        <span className="rr-face" aria-hidden="true">
          <FramedAvatar
            opponent={avatarOf(rival.avatar)}
            size={frame ? 44 : 52}
            frame={frame}
          />
        </span>
        <span className="rr-text">
          <b {...CLARITY_MASK}>{rival.name}</b>
          <small>{R.ago(ago.n, ago.unit)}</small>
          <small aria-label={R.scoreLabel(rival.w, rival.l, rival.d)}>
            <BarChart3 size={13} aria-hidden="true" />
            <span aria-hidden="true">{R.score(rival.w, rival.l)}</span>
          </small>
        </span>
      </Link>
      <Link
        className="rr-challenge"
        to={challengeLink(rival.uid, rival.name)}
        aria-label={R.challengeOf(rival.name)}
        onClick={() => track("rival_challenge")}
      >
        <Swords size={16} aria-hidden="true" /> {R.challenge}
      </Link>
      <FriendButton rival={rival} />
    </li>
  );
}

/** A busca e a lista (o conteúdo do bottom sheet). */
export function RivalsList() {
  const book = usePlayer((s) => s.player.rivals);
  const [query, setQuery] = useState("");
  const all = recentRivals(book);
  const shown = recentRivals(book, query);
  return (
    <div className="rr-rivals">
      <p className="rivals-sub">{R.sub}</p>
      {all.length >= 3 && (
        <label className="rivals-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder={R.search}
            aria-label={R.search}
            onChange={(e) => setQuery(e.target.value)}
            onBlur={() => query && track("rivals_search")}
          />
        </label>
      )}
      {shown.length ? (
        <ul className="rr-list">
          {shown.map((r) => (
            <RivalRow key={r.uid} rival={r} />
          ))}
        </ul>
      ) : (
        <p className="rivals-empty">{all.length ? R.none : R.empty}</p>
      )}
    </div>
  );
}

/**
 * Faixa "Rivais recentes (N)" no card do duelo (só depois do primeiro duelo contra uma pessoa).
 * Tocar abre o bottom sheet.
 */
export function RivalsStrip() {
  const book = usePlayer((s) => s.player.rivals);
  const [open, setOpen] = useState(false);
  const rivals = recentRivals(book);
  if (!rivals.length && !open) return null;
  return (
    <>
      <button
        type="button"
        className="duel-sent-strip rivals-strip"
        aria-label={R.stripLabel(rivals.length)}
        onClick={() => {
          track("rivals_open", { count: rivals.length });
          setOpen(true);
        }}
      >
        <span className="duel-sent-faces" aria-hidden="true">
          {rivals.slice(0, 3).map((r) => (
            <FramedAvatar key={r.uid} opponent={avatarOf(r.avatar)} size={26} />
          ))}
        </span>
        <span className="duel-sent-text">
          <b>{R.strip(rivals.length)}</b>
          <small>{R.stripSub}</small>
        </span>
        <ChevronRight size={20} aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <BottomSheet
            title={R.title}
            className="rivals-sheet"
            onClose={() => setOpen(false)}
          >
            <RivalsList />
          </BottomSheet>
        )}
      </AnimatePresence>
    </>
  );
}
