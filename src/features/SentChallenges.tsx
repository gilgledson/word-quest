/**
 * Desafios enviados: as salas de desafio direto que o jogador criou e que ainda esperam o outro
 * aceitar. Ficam só na tela inicial: uma faixa no card do duelo abre um bottom sheet com a lista
 * (rosto e nome de quem foi desafiado). Cada um tem "Cancelar",
 * com confirmação. Referência: docs/referencias/desafios-enviados-chatgpt.png.
 */
import { cancelBuilderGame } from "../services/builderOnline";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type PanInfo,
} from "motion/react";
import {
  ChevronRight,
  Clock3,
  Hourglass,
  Send,
  Star,
  Swords,
  X,
} from "lucide-react";
import { OpponentAvatar } from "../components/OpponentAvatar";
import { avatarOf } from "../game/avatars";
import { ROOM_EXPIRE_MS } from "../game/online";
import { onlineText as T } from "../i18n/online";
import { onlineBackend, onlineErrorText } from "../services/online";
import { loadProfile } from "../services/profile";
import { track } from "../services/telemetry";
import { useMatchItems, useMatches, type MatchItem } from "./myMatches";
import { forget } from "./onlineCleanup";

/** Os desafios diretos que este jogador mandou e que ninguém aceitou ainda (mais novos primeiro). */
export function useSentChallenges(): MatchItem[] {
  const uid = useMatches((s) => s.uid);
  return useMatchItems()
    .filter(
      (m) =>
        m.state === "waiting" && !!m.room.invite && m.room.host.uid === uid,
    )
    .sort((a, b) => (b.room.createdAt ?? 0) - (a.room.createdAt ?? 0));
}

/** Rosto de quem foi desafiado (o desafio guarda só o nome; o rosto vem do perfil público). */
const faces = new Map<string, Promise<string>>();
function useInviteFace(uid: string) {
  const [avatar, setAvatar] = useState<string>();
  useEffect(() => {
    let alive = true;
    if (!faces.has(uid))
      faces.set(
        uid,
        loadProfile(uid)
          .then((p) => p?.avatar ?? "jogador")
          .catch(() => "jogador"),
      );
    void faces.get(uid)!.then((a) => alive && setAvatar(a));
    return () => {
      alive = false;
    };
  }, [uid]);
  return avatar ?? "jogador";
}

/**
 * Cancela o desafio: apaga a sala só se ninguém entrou (na mesma transação do servidor). A aposta
 * reservada volta inteira. Devolve false quando o outro aceitou neste instante (a partida começou).
 */
export async function cancelChallenge(
  code: string,
  from: "lista" | "espera" = "lista",
): Promise<boolean> {
  // Desafio do Construtor: quem cancela é a Function (o cliente não escreve nessas salas).
  const room = useMatches.getState().rooms[code] as { mode?: string } | null;
  let ok: boolean;
  if (room?.mode === "builder")
    ok = await cancelBuilderGame(code).then(
      () => true,
      () => false,
    );
  else ok = await (await onlineBackend()).withdraw(code);
  if (ok) {
    forget(code, "draw");
    track("room_canceled", { from });
  }
  return ok;
}

const hoursSince = (at: number | undefined, now = Date.now()) =>
  at ? Math.floor((now - at) / 3_600_000) : 0;

/** Horas que faltam para o desafio expirar (a sala sem ninguém fecha em `ROOM_EXPIRE_MS`). */
const hoursLeft = (at: number | undefined, now = Date.now()) =>
  Math.max(0, Math.ceil(((at ?? now) + ROOM_EXPIRE_MS - now) / 3_600_000));

/**
 * Um desafio enviado (docs/referencias/desafios-enviados-item.png): rosto de quem foi desafiado
 * numa moldura dourada, nome, "Aguardando resposta", há quanto tempo, quanto falta para expirar
 * (com a barra que esvazia) e "Cancelar".
 */
function SentRow({
  item,
  onCancel,
}: {
  item: MatchItem;
  onCancel: (item: MatchItem) => void;
}) {
  const invite = item.room.invite!;
  const avatar = useInviteFace(invite.uid);
  const left = hoursLeft(item.room.createdAt);
  const full = ROOM_EXPIRE_MS / 3_600_000;
  return (
    <li className="sent-challenge">
      <span className="sent-challenge-face" aria-hidden="true">
        <OpponentAvatar opponent={avatarOf(avatar)} size={64} />
        <Star className="sent-challenge-star" size={18} fill="currentColor" />
      </span>
      <span className="sent-challenge-body">
        <span className="sent-challenge-top">
          <b>{invite.name}</b>
          <button
            type="button"
            className="sent-challenge-cancel"
            aria-label={T.sentCancelLabel(invite.name)}
            onClick={() => onCancel(item)}
          >
            <X size={16} strokeWidth={3} aria-hidden="true" />
            {T.sentCancel}
          </button>
        </span>
        <span className="sent-challenge-status">
          <Send size={15} aria-hidden="true" /> {T.sentStatus}
        </span>
        <span className="sent-challenge-times">
          <span className="sent-challenge-ago">
            <Clock3 size={16} aria-hidden="true" />{" "}
            {T.sentAgo(hoursSince(item.room.createdAt))}
          </span>
          <span
            className="sent-challenge-expire"
            aria-label={T.sentExpiresLabel(left)}
          >
            <span aria-hidden="true">
              <Hourglass size={15} /> {T.sentExpiresIn} <b>{left} h</b>
            </span>
            <span
              className="sent-challenge-bar"
              aria-hidden="true"
              style={{ "--left": `${(left / full) * 100}%` } as CSSProperties}
            />
          </span>
        </span>
      </span>
    </li>
  );
}

/** Pergunta antes de cancelar ("Cancelar desafio para Deilton?"). */
function CancelConfirm({
  item,
  busy,
  onYes,
  onNo,
}: {
  item: MatchItem;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const name = item.room.invite!.name;
  // Por cima de tudo (fora do bottom sheet, que se move e cortaria o fundo escuro).
  return createPortal(
    <div
      className="sent-confirm"
      role="alertdialog"
      aria-modal="true"
      aria-label={T.cancelAsk(name)}
    >
      <button
        type="button"
        className="sent-confirm-close"
        aria-label={T.closeSheet}
        onClick={onNo}
      >
        <X size={18} aria-hidden="true" />
      </button>
      <span className="sent-confirm-icon" aria-hidden="true">
        <Swords size={26} />
      </span>
      <p>{T.cancelAsk(name)}</p>
      <div className="sent-confirm-actions">
        <button
          type="button"
          className="button sent-confirm-yes"
          disabled={busy}
          onClick={onYes}
        >
          {T.cancelYes}
        </button>
        <button
          type="button"
          className="button sent-confirm-keep"
          disabled={busy}
          onClick={onNo}
        >
          {T.cancelKeep}
        </button>
      </div>
    </div>,
    document.body,
  );
}

/**
 * A lista de desafios enviados, com a confirmação de cancelar e o aviso do resultado (no bottom
 * sheet da tela inicial).
 */
export function SentChallengesList({
  items,
  showEmpty = false,
}: {
  items: MatchItem[];
  showEmpty?: boolean;
}) {
  const [asking, setAsking] = useState<MatchItem>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const confirm = async () => {
    if (!asking) return;
    const name = asking.room.invite!.name;
    setBusy(true);
    try {
      setNote(
        (await cancelChallenge(asking.code))
          ? T.cancelDone(name)
          : T.cancelLate(name),
      );
    } catch (e) {
      setNote(onlineErrorText(e));
    } finally {
      setBusy(false);
      setAsking(undefined);
    }
  };
  return (
    <>
      {items.length > 0 && (
        <ul className="sent-challenges">
          {items.map((m) => (
            <SentRow key={m.code} item={m} onCancel={setAsking} />
          ))}
        </ul>
      )}
      {!items.length && showEmpty && !note && (
        <p className="sent-empty">{T.sentEmpty}</p>
      )}
      {note && (
        <p className="sent-note" role="status">
          {note}
        </p>
      )}
      {asking && (
        <CancelConfirm
          item={asking}
          busy={busy}
          onYes={() => void confirm()}
          onNo={() => setAsking(undefined)}
        />
      )}
    </>
  );
}

/** Bottom sheet: sobe de baixo, fecha arrastando para baixo, tocando fora ou no X. */
function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const still = useReducedMotion();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const dragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 600) onClose();
  };
  return createPortal(
    <motion.div
      className="sheet-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.section
        className="bottom-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={still ? { opacity: 0 } : { y: "100%" }}
        animate={still ? { opacity: 1 } : { y: 0 }}
        exit={still ? { opacity: 0 } : { y: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        drag={still ? false : "y"}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={dragEnd}
      >
        <span className="bottom-sheet-handle" aria-hidden="true" />
        <header className="bottom-sheet-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="bottom-sheet-close"
            aria-label={T.closeSheet}
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="bottom-sheet-body">{children}</div>
      </motion.section>
    </motion.div>,
    document.body,
  );
}

/**
 * Faixa "Desafios enviados (N) • aguardando resposta" no card do duelo da tela inicial (só com
 * algum desafio esperando). Tocar abre o bottom sheet com a lista e o "Cancelar".
 */
export function SentChallengesStrip() {
  const items = useSentChallenges();
  const [open, setOpen] = useState(false);
  // A lista do sheet fica a mesma enquanto ele está aberto (o desafio cancelado mostra o aviso).
  const shown = items.slice(0, 3);
  return (
    <>
      {items.length > 0 && (
        <button
          type="button"
          className="duel-sent-strip"
          aria-label={T.sentStripLabel(items.length)}
          onClick={() => {
            track("sent_challenges_open", { count: items.length });
            setOpen(true);
          }}
        >
          <span className="duel-sent-faces" aria-hidden="true">
            {shown.map((m) => (
              <StripFace key={m.code} uid={m.room.invite!.uid} />
            ))}
          </span>
          <span className="duel-sent-text">
            <b>{T.sentStrip(items.length)}</b>
            <small>{T.sentStripSub}</small>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      )}
      <AnimatePresence>
        {open && (
          <BottomSheet title={T.sentTitle} onClose={() => setOpen(false)}>
            <SentChallengesList items={items} showEmpty />
          </BottomSheet>
        )}
      </AnimatePresence>
    </>
  );
}

function StripFace({ uid }: { uid: string }) {
  const avatar = useInviteFace(uid);
  return <OpponentAvatar opponent={avatarOf(avatar)} size={26} />;
}
