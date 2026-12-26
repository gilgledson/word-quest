/**
 * Caixa de entrada do jogador (plano: docs/planos/perfil-jogador.md): desafios para duelo, pedidos
 * de amizade e a lista de amigos. Um observador só (no layout) acompanha as três listas no
 * servidor; o sino do topo, a tela de notificações e a aba Amigos leem daqui.
 */
import { cancelBuilderGame } from "../services/builderOnline";
import { BT } from "../i18n/builder";
import { CLARITY_MASK } from "../services/clarity";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, X } from "lucide-react";
import { create } from "zustand";
import { FramedAvatar } from "../components/FrameArt";
import { avatarOf } from "../game/avatars";
import { currentFrame, isFrameId } from "../game/frames";
import { ROOM_EXPIRE_MS } from "../game/online";
import { onlineText as T } from "../i18n/online";
import {
  onlineAvailable,
  onlineBackend,
  type Challenge,
  type FriendEntry,
  type Gift,
  type TeamMessage,
} from "../services/online";
import { isValidGift } from "../game/gifts";
import { enableDuelPush } from "../services/push";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";

interface Inbox {
  uid?: string;
  challenges: Challenge[];
  requests: FriendEntry[];
  friends: FriendEntry[];
  /** Presentes de amigos ainda fechados (só os válidos), o mais antigo primeiro. */
  gifts: Gift[];
  /** Mensagens da equipe ainda não fechadas, a mais antiga primeiro. */
  team: TeamMessage[];
}
export const useInbox = create<Inbox>(() => ({
  challenges: [],
  requests: [],
  friends: [],
  gifts: [],
  team: [],
}));

/** Desafios ainda válidos (48 h), o mais novo primeiro. */
export const liveChallenges = (list: Challenge[], now = Date.now()) =>
  list.filter((c) => now - c.at <= ROOM_EXPIRE_MS).sort((a, b) => b.at - a.at);
const newestFirst = (list: FriendEntry[]) =>
  [...list].sort((a, b) => b.at - a.at);

/** Amigos que o jogador ainda não viu (aceitaram o pedido dele). */
export function useNewFriends() {
  const seen = usePlayer((s) => s.player.friendsSeen);
  const friends = useInbox((s) => s.friends);
  return friends.filter((f) => !seen?.includes(f.uid));
}
/** Marca amigos como vistos (fechar o painel, aceitar um pedido). */
export function markFriendsSeen(uids: string[]) {
  if (!uids.length) return;
  usePlayer.getState().update((p) => ({
    ...p,
    friendsSeen: [...new Set([...(p.friendsSeen ?? []), ...uids])].slice(-500),
  }));
}

/** O número do sino: o que espera resposta (desafios, pedidos, presentes) e os amigos novos. */
export function useInboxCount() {
  const waiting = useInbox(
    (s) =>
      liveChallenges(s.challenges).length +
      s.requests.length +
      s.gifts.length +
      s.team.length,
  );
  return waiting + useNewFriends().length;
}

/**
 * Quem já aparece para outros jogadores (está na liga ou já jogou online) acompanha a caixa de
 * entrada; os outros não recebem nada e não precisam abrir conexão. Quem mandou uma sugestão também,
 * para receber a resposta da equipe.
 */
export const useInboxEnabled = () =>
  usePlayer(
    (s) =>
      onlineAvailable() &&
      (!!(s.player.league || s.player.leagueTier) ||
        !!s.player.onlineMatches?.length ||
        !!Object.keys(s.player.blocked ?? {}).length ||
        !!s.player.feedbackSent),
  );

/** Observador da caixa de entrada (fica no layout, uma vez só). */
export function InboxWatcher() {
  const enabled = useInboxEnabled();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const stops: (() => void)[] = [];
    void (async () => {
      try {
        // Quem já deu a permissão tem o token renovado (ele muda de vez em quando).
        void enableDuelPush({ ask: false });
        const backend = await onlineBackend();
        const uid = await backend.uid();
        if (!alive) return;
        useInbox.setState({ uid });
        const put = (patch: Partial<Inbox>) =>
          alive && useInbox.setState(patch);
        // Quem foi bloqueado não aparece (o servidor já recusa; isto cobre o que veio antes).
        const allowed = (from: string) =>
          !usePlayer.getState().player.blocked?.[from];
        if (backend.blocks)
          stops.push(
            backend.blocks(uid, (l) => {
              if (!alive) return;
              const blocked = Object.fromEntries(
                l.map((e) => [e.uid, { name: e.name, at: e.at }]),
              );
              usePlayer
                .getState()
                .update((p) => (l.length || p.blocked ? { ...p, blocked } : p));
              useInbox.setState((s) => ({
                challenges: s.challenges.filter((c) => !blocked[c.from]),
                requests: s.requests.filter((r) => !blocked[r.uid]),
              }));
            }),
          );
        if (backend.challenges)
          stops.push(
            backend.challenges(uid, (l) =>
              put({ challenges: l.filter((c) => allowed(c.from)) }),
            ),
          );
        if (backend.friendRequests)
          stops.push(
            backend.friendRequests(uid, (l) =>
              put({
                requests: newestFirst(l.filter((r) => allowed(r.uid))),
              }),
            ),
          );
        if (backend.friends)
          stops.push(
            backend.friends(uid, (l) =>
              put({
                friends: [...l].sort((a, b) => a.name.localeCompare(b.name)),
              }),
            ),
          );
        if (backend.gifts)
          stops.push(
            backend.gifts(uid, (l) =>
              put({
                gifts: l.filter(isValidGift).sort((a, b) => a.at - b.at),
              }),
            ),
          );
        if (backend.teamMessages)
          stops.push(
            backend.teamMessages(uid, (l) =>
              put({ team: [...l].sort((a, b) => a.at - b.at) }),
            ),
          );
      } catch {
        /* Sem internet: sem novidades. */
      }
    })();
    return () => {
      alive = false;
      stops.forEach((s) => s());
      useInbox.setState({
        challenges: [],
        requests: [],
        friends: [],
        gifts: [],
        team: [],
      });
    };
  }, [enabled]);
  return null;
}

/** O que o jogador mostra de si num pedido de amizade. */
export const myEntry = () => {
  const p = usePlayer.getState().player;
  const frame = currentFrame(p);
  return {
    name: (p.name.trim() || "?").slice(0, 30),
    avatar: p.avatar,
    ...(frame ? { frame } : {}),
  };
};

function Face({ avatar, frame }: { avatar: string; frame?: string }) {
  const framed = isFrameId(frame) ? frame : undefined;
  return (
    <span className="inbox-face" aria-hidden="true">
      <FramedAvatar
        opponent={avatarOf(avatar)}
        size={framed ? 30 : 44}
        frame={framed}
      />
    </span>
  );
}

/** Uma linha com quem, o que aconteceu e Aceitar/Recusar. */
function InboxRow({
  name,
  avatar,
  frame,
  verb,
  label,
  acceptLabel,
  declineLabel,
  accept,
  onDecline,
  busy,
}: {
  name: string;
  avatar: string;
  frame?: string;
  verb: string;
  label: string;
  acceptLabel: string;
  declineLabel: string;
  accept: { to?: string; onClick: () => void };
  onDecline: () => void;
  busy: boolean;
}) {
  const acceptContent = (
    <>
      <Check size={18} aria-hidden="true" />{" "}
      <span className="inbox-accept-label">{T.accept}</span>
    </>
  );
  return (
    <li className="inbox-row">
      <Face avatar={avatar} frame={frame} />
      <span className="inbox-who" aria-label={label}>
        <b {...CLARITY_MASK}>{name}</b>
        <small>{verb}</small>
      </span>
      {accept.to ? (
        <Link
          className="inbox-accept"
          to={accept.to}
          aria-label={acceptLabel}
          onClick={accept.onClick}
        >
          {acceptContent}
        </Link>
      ) : (
        <button
          type="button"
          className="inbox-accept"
          disabled={busy}
          aria-label={acceptLabel}
          onClick={accept.onClick}
        >
          {acceptContent}
        </button>
      )}
      <button
        type="button"
        className="inbox-decline"
        disabled={busy}
        aria-label={declineLabel}
        onClick={onDecline}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * As novidades que pedem resposta: desafios (aceitar entra na sala; recusar encerra sem vencedor e
 * avisa quem desafiou) e pedidos de amizade (aceitar ou recusar). `only` limita a um dos tipos.
 */
export function InboxList({ only }: { only?: "requests" }) {
  const all = useInbox((s) => s.challenges);
  const challenges = only ? [] : liveChallenges(all);
  const requests = useInbox((s) => s.requests);
  const [busy, setBusy] = useState("");
  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    try {
      await action();
    } catch {
      /* Sem internet: a linha fica para tentar de novo. */
    } finally {
      setBusy("");
    }
  };
  const declineChallenge = (c: Challenge) =>
    run(c.code, async () => {
      if (c.mode === "builder") await cancelBuilderGame(c.code);
      else {
        const backend = await onlineBackend();
        await backend.decline?.(c.code);
      }
      track("challenge_declined");
      useInbox.setState((s) => ({
        challenges: s.challenges.filter((x) => x.code !== c.code),
      }));
    });
  const answer = (r: FriendEntry, accept: boolean) =>
    run(r.uid, async () => {
      const backend = await onlineBackend();
      await backend.answerFriend?.(r, accept, myEntry());
      track(accept ? "friend_accept" : "friend_decline");
      // Quem o próprio jogador aceitou não volta como novidade.
      if (accept) {
        markFriendsSeen([r.uid]);
        void enableDuelPush({ ask: true });
      }
      useInbox.setState((s) => ({
        requests: s.requests.filter((x) => x.uid !== r.uid),
      }));
    });
  if (!challenges.length && !requests.length) return null;
  return (
    <ul className="inbox-list">
      {challenges.map((c) => (
        <InboxRow
          key={c.code}
          name={c.name}
          avatar={c.avatar}
          frame={c.frame}
          verb={
            c.mode === "builder"
              ? `${T.challengeVerb} · ${BT.modeShort}`
              : T.challengeVerb
          }
          label={T.challengeFrom(c.name)}
          acceptLabel={T.acceptOf(c.name)}
          declineLabel={T.declineOf(c.name)}
          accept={{
            to:
              c.mode === "builder"
                ? `/construtor/online/${c.code}`
                : `/online/${c.code}`,
            onClick: () => track("challenge_accepted"),
          }}
          onDecline={() => void declineChallenge(c)}
          busy={busy === c.code}
        />
      ))}
      {requests.map((r) => (
        <InboxRow
          key={r.uid}
          name={r.name}
          avatar={r.avatar}
          frame={r.frame}
          verb={T.friendVerb}
          label={T.friendFrom(r.name)}
          acceptLabel={T.acceptFriendOf(r.name)}
          declineLabel={T.declineFriendOf(r.name)}
          accept={{ onClick: () => void answer(r, true) }}
          onDecline={() => void answer(r, false)}
          busy={busy === r.uid}
        />
      ))}
    </ul>
  );
}
export { Face as InboxFace };
