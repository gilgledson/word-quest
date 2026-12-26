/**
 * Denunciar e bloquear outro jogador. O bloqueio fica em `blocks/{eu}/{outro}` e vale no servidor
 * (as regras do banco e as Functions do Construtor recusam convite, entrada na sala, amizade e
 * presente entre os dois); no aparelho, `Player.blocked` guarda a lista para esconder o nome e as
 * mensagens na hora. A denúncia fica em `reports/{denunciado}/{quem denunciou}` e ninguém lê pelo
 * app: o dono vê no console do Firebase → Realtime Database → reports.
 */
import { useMemo, useState } from "react";
import { Flag } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { BottomSheet } from "../components/BottomSheet";
import { safetyT as S } from "../i18n/safety";
import { CLARITY_MASK } from "../services/clarity";
import {
  onlineBackend,
  REPORT_REASONS,
  type ReportReason,
} from "../services/online";
import type { Player } from "../services/repository";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { useInbox } from "./inbox";

export interface OtherPlayer {
  uid: string;
  name: string;
}
/** De onde veio a denúncia (vai junto dela). */
export type SafetyFrom = "profile" | "duel";

export const isBlocked = (p: Pick<Player, "blocked">, uid?: string) =>
  !!uid && !!p.blocked?.[uid];
export const useBlocked = (uid?: string) =>
  usePlayer((s) => isBlocked(s.player, uid));
/** O nome a mostrar numa lista: o de quem foi bloqueado não aparece. */
export const shownName = (
  p: Pick<Player, "blocked">,
  uid: string,
  name: string,
) => (isBlocked(p, uid) ? S.blockedName : name);

/** Os rivais recentes sem quem foi bloqueado. */
export function useRivalBook() {
  const book = usePlayer((s) => s.player.rivals);
  const blocked = usePlayer((s) => s.player.blocked);
  return useMemo(
    () =>
      book && blocked
        ? Object.fromEntries(
            Object.entries(book).filter(([uid]) => !blocked[uid]),
          )
        : book,
    [book, blocked],
  );
}

/** Bloqueia: desfaz a amizade e tira da caixa de entrada o que veio dele. Falha sobe como erro. */
export async function blockPlayer(
  { uid, name }: OtherPlayer,
  from: SafetyFrom,
) {
  const b = await onlineBackend();
  await b.block?.(uid, name);
  usePlayer.getState().update((p) => ({
    ...p,
    blocked: { ...p.blocked, [uid]: { name, at: Date.now() } },
  }));
  track("player_block", { from });
  const pending = useInbox.getState().challenges.filter((c) => c.from === uid);
  useInbox.setState((s) => ({
    friends: s.friends.filter((f) => f.uid !== uid),
    requests: s.requests.filter((r) => r.uid !== uid),
    challenges: s.challenges.filter((c) => c.from !== uid),
  }));
  // O bloqueio já vale; recusar os desafios dele só encerra as salas mais cedo.
  for (const c of pending)
    if (c.mode !== "builder") void b.decline?.(c.code).catch(() => {});
}

export async function unblockPlayer(uid: string) {
  await (await onlineBackend()).unblock?.(uid);
  usePlayer.getState().update((p) => {
    const { [uid]: _gone, ...blocked } = p.blocked ?? {};
    return { ...p, blocked };
  });
  track("player_unblock");
}

function SafetySheet({
  other,
  from,
  onClose,
}: {
  other: OtherPlayer;
  from: SafetyFrom;
  onClose: () => void;
}) {
  const already = useBlocked(other.uid);
  const [reason, setReason] = useState<ReportReason>();
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [done, setDone] = useState("");
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNote("");
    try {
      await action();
    } catch {
      setNote(S.error);
    } finally {
      setBusy(false);
    }
  };
  const report = () =>
    run(async () => {
      if (!reason) return;
      await (
        await onlineBackend()
      ).report?.(other.uid, { reason, name: other.name, from });
      track("player_report", { reason, from });
      if (already || !alsoBlock) return setDone(S.sent);
      try {
        await blockPlayer(other, from);
        setDone(S.sentAndBlocked);
      } catch {
        setNote(S.sentNotBlocked);
      }
    });
  const onlyBlock = () =>
    run(async () => {
      await blockPlayer(other, from);
      setDone(S.blocked);
    });
  return (
    <BottomSheet title={S.title} className="safety-sheet" onClose={onClose}>
      {done ? (
        <>
          <p className="safety-done" role="status">
            {done}
          </p>
          <button
            type="button"
            className="button primary safety-send"
            onClick={onClose}
          >
            {S.close}
          </button>
        </>
      ) : (
        <>
          <fieldset className="safety-reasons">
            <legend {...CLARITY_MASK}>{S.ask(other.name)}</legend>
            {REPORT_REASONS.map((r) => (
              <label key={r}>
                <input
                  type="radio"
                  name="safety-reason"
                  checked={reason === r}
                  onChange={() => setReason(r)}
                />
                {S.reasons[r]}
              </label>
            ))}
          </fieldset>
          {!already && (
            <>
              <label className="safety-also">
                <input
                  type="checkbox"
                  checked={alsoBlock}
                  onChange={(e) => setAlsoBlock(e.target.checked)}
                />
                {S.alsoBlock}
              </label>
              <p className="safety-note">{S.blockNote}</p>
            </>
          )}
          {note && (
            <p className="safety-error" role="alert">
              {note}
            </p>
          )}
          <button
            type="button"
            className="button primary safety-send"
            disabled={!reason || busy}
            onClick={() => void report()}
          >
            {S.send}
          </button>
          {!already && (
            <button
              type="button"
              className="safety-link"
              disabled={busy}
              onClick={() => void onlyBlock()}
            >
              {S.onlyBlock}
            </button>
          )}
        </>
      )}
    </BottomSheet>
  );
}

/** "Denunciar ou bloquear": o link que abre a folha (perfil do jogador e mensagens do duelo). */
export function SafetyButton({
  other,
  from,
}: {
  other: OtherPlayer;
  from: SafetyFrom;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="safety-link"
        aria-label={S.openOf(other.name)}
        onClick={() => setOpen(true)}
      >
        <Flag size={15} aria-hidden="true" /> {S.open}
      </button>
      <AnimatePresence>
        {open && (
          <SafetySheet
            other={other}
            from={from}
            onClose={() => setOpen(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

export function UnblockButton({ other }: { other: OtherPlayer }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        className="friend-challenge safety-unblock"
        aria-label={S.unblockOf(other.name)}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setFailed(false);
          void unblockPlayer(other.uid)
            .catch(() => setFailed(true))
            .finally(() => setBusy(false));
        }}
      >
        {S.unblock}
      </button>
      {failed && (
        <small className="safety-error" role="alert">
          {S.unblockError}
        </small>
      )}
    </>
  );
}

/** Aba Amigos: quem o jogador bloqueou, com Desbloquear. Sem ninguém, não aparece. */
export function BlockedList() {
  const blocked = usePlayer((s) => s.player.blocked);
  const list = Object.entries(blocked ?? {}).sort((a, b) => b[1].at - a[1].at);
  if (!list.length) return null;
  return (
    <section aria-label={S.listTitle}>
      <h2>{S.listTitle}</h2>
      <ul className="inbox-list">
        {list.map(([uid, e]) => (
          <li key={uid} className="inbox-row safety-row">
            <span className="inbox-who">
              <b {...CLARITY_MASK}>{e.name}</b>
            </span>
            <UnblockButton other={{ uid, name: e.name }} />
          </li>
        ))}
      </ul>
    </section>
  );
}
