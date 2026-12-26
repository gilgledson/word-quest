/**
 * Mensagens rápidas no duelo entre pessoas (game/duelChat): o botão de balão no topo abre um bottom
 * sheet com frases e emojis prontos; a mensagem aparece num balão saindo do rosto de quem mandou.
 * Referência: docs/referencias/rivais-recentes-mensagens-chatgpt.png.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { BottomSheet } from "../../components/BottomSheet";
import {
  CHAT_EMOJIS,
  CHAT_FRESH_MS,
  CHAT_PHRASES,
  CHAT_SHOW_MS,
  isChatId,
  isEmoji,
  type ChatEmoji,
  type ChatId,
  type ChatLine,
} from "../../game/duelChat";
import { rivalsText as R } from "../../i18n/rivals";
import { track } from "../../services/telemetry";
import { SafetyButton, type OtherPlayer } from "../playerSafety";

export interface DuelChatProps {
  /** Última mensagem deste jogador e do amigo na sala. */
  mine?: ChatLine;
  theirs?: ChatLine;
  /** O amigo (para denunciar ou bloquear pela folha das mensagens). */
  rival?: OtherPlayer;
  /** Manda a mensagem; false quando foi cedo demais (intervalo mínimo). */
  say: (id: ChatId) => boolean;
}

export const chatText = (id: ChatId) =>
  isEmoji(id) ? CHAT_EMOJIS[id] : R.phrases[id];

/**
 * A mensagem a mostrar agora: a que chegou depois de a tela abrir ou, na abertura, uma recente
 * (`CHAT_FRESH_MS`). Some depois de `CHAT_SHOW_MS`.
 */
function useBalloon(line: ChatLine | undefined) {
  const opened = useRef(Date.now());
  const [shown, setShown] = useState<{ id: ChatId; at: number }>();
  const at = line?.at;
  const m = line?.m;
  useEffect(() => {
    if (!at || !isChatId(m)) return;
    if (at < opened.current - CHAT_FRESH_MS) return;
    setShown({ id: m, at });
    const t = window.setTimeout(
      () => setShown((s) => (s?.at === at ? undefined : s)),
      CHAT_SHOW_MS,
    );
    return () => window.clearTimeout(t);
  }, [at, m]);
  return shown;
}

function Balloon({
  side,
  shown,
  label,
}: {
  side: "me" | "rival";
  shown?: { id: ChatId; at: number };
  label: (text: string) => string;
}) {
  const still = useReducedMotion();
  return (
    <AnimatePresence>
      {shown && (
        <motion.p
          key={shown.at}
          className={`duel-balloon ${side}${isEmoji(shown.id) ? " emoji" : ""}`}
          role="status"
          aria-label={label(chatText(shown.id))}
          initial={still ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: -6 }}
          animate={still ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ type: "spring", stiffness: 520, damping: 28 }}
        >
          <span aria-hidden="true">{chatText(shown.id)}</span>
        </motion.p>
      )}
    </AnimatePresence>
  );
}

/** Balões das duas pontas do placar (ficam por cima, logo abaixo da linha dos jogadores). */
export function DuelBalloons({
  chat,
  rivalName,
}: {
  chat: DuelChatProps;
  rivalName: string;
}) {
  const mine = useBalloon(chat.mine);
  const theirs = useBalloon(chat.theirs);
  return (
    <div className="duel-balloons">
      <Balloon side="me" shown={mine} label={R.chatSent} />
      <Balloon
        side="rival"
        shown={theirs}
        label={(text) => R.chatFrom(rivalName, text)}
      />
    </div>
  );
}

/** Balão de conversa colorido (branco com borda dourada e três pontinhos coloridos). */
function ChatIcon() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="duel-chat-icon">
      <path
        d="M16 3C8.8 3 3 7.6 3 13.3c0 3 1.5 5.6 4 7.5L6 25.5l5.4-2.6c1.4.4 3 .6 4.6.6 7.2 0 13-4.6 13-10.3S23.2 3 16 3Z"
        fill="#fff"
        stroke="#ffb800"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="10.5" cy="13.4" r="2.3" fill="#ff5a5f" />
      <circle cx="16" cy="13.4" r="2.3" fill="#ffb800" />
      <circle cx="21.5" cy="13.4" r="2.3" fill="#2fbf71" />
    </svg>
  );
}

/** Botão redondo à direita do banco de letras que abre as mensagens rápidas. */
export function DuelChatButton({ chat }: { chat: DuelChatProps }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const send = (id: ChatId) => {
    if (!chat.say(id)) {
      setNote(R.chatWait);
      return;
    }
    setNote("");
    setOpen(false);
  };
  return (
    <>
      {/* Mesmo estilo do botão Loja (ícone colorido e a palavra embaixo). */}
      <button
        type="button"
        className="quick-shop-button duel-chat-button"
        aria-label={R.chatOpen}
        onClick={() => {
          track("duel_chat_open");
          setOpen(true);
        }}
      >
        <ChatIcon />
        <span aria-hidden="true">{R.chatShort}</span>
      </button>
      <AnimatePresence>
        {open && (
          <BottomSheet
            title={R.chatTitle}
            className="duel-chat-sheet"
            onClose={() => setOpen(false)}
          >
            <div className="duel-chat-phrases">
              {CHAT_PHRASES.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="duel-chat-chip"
                  onClick={() => send(id)}
                >
                  {R.phrases[id]}
                </button>
              ))}
            </div>
            <div className="duel-chat-emojis">
              {(Object.keys(CHAT_EMOJIS) as ChatEmoji[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  className="duel-chat-emoji"
                  aria-label={R.emojiLabel[id]}
                  onClick={() => send(id)}
                >
                  <span aria-hidden="true">{CHAT_EMOJIS[id]}</span>
                </button>
              ))}
            </div>
            {note && (
              <p className="duel-chat-note" role="status">
                {note}
              </p>
            )}
            {chat.rival && <SafetyButton other={chat.rival} from="duel" />}
          </BottomSheet>
        )}
      </AnimatePresence>
    </>
  );
}
