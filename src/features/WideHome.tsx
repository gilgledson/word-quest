/**
 * Tela inicial da versão web em tela larga (referência: docs/referencias/web-larga-chatgpt.webp):
 * Aventura e Duelo online lado a lado, a coluna da direita com Minhas partidas, Amigos (ou rivais
 * recentes) e a Liga, e embaixo os atalhos do Desafio do Dia, do Grande Livro e do Casual. Usa os
 * mesmos cartões da tela do celular (WorldCard, DuelCard, LeagueHomeCard); só a arrumação muda.
 */
import type { ReactNode } from "react";
import { ONLINE_PRIMARY_WINS } from "./FirstHome";
import { Link } from "react-router-dom";
import { ArrowRight, KeyRound, SquarePlus, Swords } from "lucide-react";
import { usePlayer } from "../stores/player";
import { levels, today } from "../data/catalog";
import { dailyFinished } from "../game/dailyShare";
import { useRivalBook } from "./playerSafety";
import { recentRivals } from "../game/rivals";
import { rivalProfile, roomSource } from "../game/online";
import { avatarOf } from "../game/avatars";
import { OpponentAvatar } from "../components/OpponentAvatar";
import { CLARITY_MASK } from "../services/clarity";
import { onlineAvailable } from "../services/online";
import { bookEnabled } from "../services/featureFlags";
import { track } from "../services/telemetry";
import { wideT as w } from "../i18n/wide";
import { onlineText as onlineT } from "../i18n/online";
import { BT } from "../i18n/builder";
import { WorldCard } from "./WorldCard";
import { DuelCard } from "./DuelCard";
import { LeagueHomeCard } from "./League";
import { useMatchItems, type MatchItem } from "./myMatches";
import { InboxFace, useInbox, useInboxEnabled } from "./inbox";
import { challengeLink } from "./Friends";

/** Quantas linhas cabem nos painéis da direita (o resto fica em "Ver todas"). */
export const SIDE_ROWS = 4;

function Panel({
  title,
  more,
  className = "",
  children,
}: {
  title: string;
  more?: { to: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`wide-panel ${className}`} aria-label={title}>
      <div className="wide-panel-head">
        <h2>{title}</h2>
        {more && (
          <Link to={more.to} className="wide-panel-more">
            {more.label} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

const chip = ({ room, state }: MatchItem) =>
  state === "yourTurn"
    ? onlineT.yourTurn
    : state === "theirTurn"
      ? onlineT.theirTurnChip
      : state === "waiting"
        ? roomSource(room) === "busca"
          ? onlineT.queuedChip
          : onlineT.waitingChip
        : onlineT.endedChip;

/** Os duelos por turnos, a vez do jogador primeiro (a lista completa fica na tela do Online). */
function MatchesPanel() {
  const items = useMatchItems();
  return (
    <Panel
      title={w.matchesTitle}
      className="wide-matches"
      more={items.length ? { to: "/online", label: w.seeAll } : undefined}
    >
      {items.length ? (
        <ul className="wide-rows">
          {items.slice(0, SIDE_ROWS).map((m) => {
            const builder = (m.room as { mode?: string }).mode === "builder";
            const name = m.rival
              ? rivalProfile(m.rival).name
              : roomSource(m.room) === "busca"
                ? onlineT.opponent
                : onlineT.yourFriend;
            return (
              <li key={m.code}>
                <Link
                  className={`wide-row ${m.state}`}
                  to={
                    builder
                      ? `/construtor/online/${m.code}`
                      : `/online/${m.code}`
                  }
                  aria-label={`${name}: ${chip(m)}`}
                >
                  {m.rival ? (
                    <OpponentAvatar
                      opponent={avatarOf(m.rival.avatar)}
                      size={40}
                    />
                  ) : (
                    <em className="wide-row-unknown" aria-hidden="true">
                      ?
                    </em>
                  )}
                  <span className="wide-row-text">
                    <b {...CLARITY_MASK}>{name}</b>
                    <small>{builder ? BT.modeBadge : BT.classicBadge}</small>
                  </span>
                  <span className={`wide-chip ${m.state}`}>{chip(m)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="wide-empty">
          {w.matchesEmpty} <Link to="/online/procurar">{w.matchesStart}</Link>
        </p>
      )}
    </Panel>
  );
}

/** Amigos com Desafiar; sem amigos, os rivais recentes (quem já duelou com o jogador). */
function FriendsPanel() {
  const enabled = useInboxEnabled();
  const friends = useInbox((s) => s.friends);
  const book = useRivalBook();
  const rivals = recentRivals(book);
  const people = enabled && friends.length ? friends : rivals;
  const title = enabled && friends.length ? w.friendsTitle : w.rivalsTitle;
  return (
    <Panel
      title={title}
      className="wide-friends"
      more={
        people.length > SIDE_ROWS
          ? { to: "/profile?aba=amigos", label: w.seeAll }
          : undefined
      }
    >
      {people.length ? (
        <ul className="wide-rows">
          {people.slice(0, SIDE_ROWS).map((f) => (
            <li key={f.uid} className="wide-row">
              <InboxFace avatar={f.avatar} frame={f.frame} />
              <Link
                className="wide-row-text"
                to={`/jogador/${f.uid}`}
                {...CLARITY_MASK}
              >
                <b>{f.name}</b>
              </Link>
              <Link
                className="wide-challenge"
                to={challengeLink(f.uid, f.name)}
                aria-label={w.challengeOf(f.name)}
                onClick={() => track("wide_challenge")}
              >
                <Swords size={15} aria-hidden="true" /> {w.challenge}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="wide-empty">{w.friendsEmpty}</p>
      )}
    </Panel>
  );
}

function Shortcut({
  art,
  title,
  text,
  to,
  cta,
  id,
}: {
  art: string;
  title: string;
  text: string;
  to: string;
  cta: string;
  id: string;
}) {
  return (
    <section className={`wide-shortcut ${id}`} aria-label={title}>
      <img src={art} alt="" decoding="async" draggable={false} />
      <h2>{title}</h2>
      <p>{text}</p>
      <Link
        className="wide-shortcut-cta"
        to={to}
        onClick={() => track("wide_shortcut", { to: id })}
      >
        {cta}
      </Link>
    </section>
  );
}

export function WideHome() {
  const wins = usePlayer(
    (s) => levels.filter((l) => s.player.stars[l.id]).length,
  );
  const dailyDone = usePlayer((s) => {
    const date = today();
    return (
      s.player.daily.includes(date) || dailyFinished(s.player.sessions, date)
    );
  });
  const online = onlineAvailable();
  return (
    <div className={`wide-home${online ? "" : " offline"}`}>
      <div className="wide-world">
        <WorldCard primary={wins < ONLINE_PRIMARY_WINS} />
      </div>
      {online && (
        <div className="wide-duel">
          <DuelCard primary={wins >= ONLINE_PRIMARY_WINS} />
          <nav className="wide-duel-links" aria-label={onlineT.playWithFriend}>
            <Link to="/online/nova" onClick={() => track("wide_create_room")}>
              <SquarePlus size={18} aria-hidden="true" /> {w.createRoom}
            </Link>
            <Link to="/online?entrar=1" onClick={() => track("wide_join_code")}>
              <KeyRound size={18} aria-hidden="true" /> {w.joinCode}
            </Link>
          </nav>
        </div>
      )}
      <aside className="wide-side">
        {online && <MatchesPanel />}
        {online && <FriendsPanel />}
        {online && <LeagueHomeCard />}
      </aside>
      <div className="wide-shortcuts">
        <Shortcut
          id="daily"
          art="/art/conquistas/diario-7.webp"
          title={w.dailyTitle}
          text={dailyDone ? w.dailyDone : w.dailyText}
          to="/daily"
          cta={dailyDone ? w.dailySee : w.dailyCta}
        />
        {bookEnabled() && (
          <Shortcut
            id="book"
            art="/art/livro/icone.webp"
            title={w.bookTitle}
            text={w.bookText}
            to="/livro"
            cta={w.bookCta}
          />
        )}
        <Shortcut
          id="casual"
          art="/art/temas/animais.webp"
          title={w.casualTitle}
          text={w.casualText}
          to="/casual"
          cta={w.casualCta}
        />
      </div>
    </div>
  );
}
