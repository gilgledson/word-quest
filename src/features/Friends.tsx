import { CLARITY_MASK } from "../services/clarity";
import { Link } from "react-router-dom";
import { Swords } from "lucide-react";
import { playerT as t } from "../i18n/player";
import { track } from "../services/telemetry";
import { GiftButton, GiftList } from "./Gifts";
import { BlockedList } from "./playerSafety";
import { InboxFace, InboxList, useInbox, useInboxEnabled } from "./inbox";

/** Link para desafiar `uid` (a configuração da partida já com o convidado). */
export const challengeLink = (uid: string, name: string) =>
  `/online/nova?desafio=${encodeURIComponent(uid)}&nome=${encodeURIComponent(name)}`;

/**
 * Aba "Amigos" do Perfil: presentes recebidos, pedidos de amizade esperando resposta e a lista de
 * amigos, cada um com Desafiar e Presente (o nome abre o perfil dele).
 */
export function FriendsPanel() {
  const enabled = useInboxEnabled();
  const friends = useInbox((s) => s.friends);
  const requests = useInbox((s) => s.requests.length);
  return (
    <div className="friends-panel">
      <GiftList section />
      {requests > 0 && (
        <section aria-label={t.requestsTitle}>
          <h2>{t.requestsTitle}</h2>
          <InboxList only="requests" />
        </section>
      )}
      <section aria-label={t.friendsTitle}>
        <h2>{t.friendsTitle}</h2>
        {!enabled || !friends.length ? (
          <p className="friends-empty">{t.noFriends}</p>
        ) : (
          <ul className="inbox-list">
            {friends.map((f) => (
              <li key={f.uid} className="inbox-row friend with-gift">
                <InboxFace avatar={f.avatar} frame={f.frame} />
                <Link
                  className="inbox-who friend-name"
                  to={`/jogador/${f.uid}`}
                  aria-label={t.open(f.name)}
                >
                  <b {...CLARITY_MASK}>{f.name}</b>
                </Link>
                <Link
                  className="friend-challenge"
                  to={challengeLink(f.uid, f.name)}
                  aria-label={t.challengeOf(f.name)}
                  onClick={() => track("friend_challenge")}
                >
                  <Swords size={18} aria-hidden="true" /> {t.challengeShort}
                </Link>
                <GiftButton friend={f} compact from="friends" />
              </li>
            ))}
          </ul>
        )}
      </section>
      <BlockedList />
    </div>
  );
}
