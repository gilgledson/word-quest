/**
 * Grande Livro na partida: botão redondo à esquerda do banco de letras (espelho do botão Loja), com
 * as palavras novas desta partida. Quando o jogador fecha uma palavra inédita, ela sai da grade e voa
 * até o botão (`flyBookWords`); ao chegar, o livro "pula" e a contagem sobe. Tocar abre uma folha com
 * as descobertas da partida e o link para o livro.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { create } from "zustand";
import { BottomSheet } from "../../components/BottomSheet";
import { usePlayer } from "../../stores/player";
import { bookT as t } from "../../i18n/book";
import { useBookSession } from "./bookSession";
import { CollectionIcon, RARITY_CLASS, RarityPill } from "./bookIcons";
import { useBookCatalog } from "./BookEntry";
import { useWideWeb } from "../../hooks/useWideWeb";
import { stageRect } from "../../web/stage";

const BOOK_ICON = "/art/livro/icone.webp";
/** Web em tela larga: o livro solto (sem moldura quadrada) cabe no medalhão redondo do botão. */
const BOOK_ICON_WIDE = "/art/livro/icone-larga.webp";
/** Duração do voo de cada palavra, a espera (a comemoração da palavra completa passa antes) e o
 * intervalo entre duas palavras do mesmo lance. */
const FLIGHT_MS = 1000;
const STAGGER_MS = 160;
const START_MS = 950;

interface Flight {
  id: number;
  word: string;
  rarity: number;
  x: number;
  y: number;
  delay: number;
}
let flightId = 0;
const useFlights = create<{ flights: Flight[] }>(() => ({ flights: [] }));

/** Manda as palavras do lance voarem da grade (centro de cada palavra, na tela) até o livro. */
export function flyBookWords(
  items: { word: string; rarity: number; x: number; y: number }[],
) {
  if (!items.length) return;
  const made = items.map((it, i) => ({
    ...it,
    id: ++flightId,
    delay: (START_MS + i * STAGGER_MS) / 1000,
  }));
  useFlights.setState((s) => ({ flights: [...s.flights, ...made] }));
}

export function BookMatchButton({
  sessionKey,
  animated,
}: {
  sessionKey: string;
  animated: boolean;
}) {
  const session = useBookSession();
  const words = session.key === sessionKey ? session.words : [];
  const flights = useFlights((s) => s.flights);
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // Contagem mostrada: só sobe quando a palavra chega ao livro (sem animação, na hora).
  const [shown, setShown] = useState(words.length);
  const [bump, setBump] = useState(0);
  const inAir = flights.length;
  useEffect(() => {
    if (!animated || !inAir) setShown(words.length);
  }, [words.length, animated, inAir]);
  // Sem animação, ninguém voa: descarta o que chegou.
  useEffect(() => {
    if (!animated && inAir) useFlights.setState({ flights: [] });
  }, [animated, inAir]);
  const land = (id: number) => {
    useFlights.setState((s) => ({
      flights: s.flights.filter((f) => f.id !== id),
    }));
    setShown((n) => Math.min(words.length, n + 1));
    setBump((b) => b + 1);
  };
  // Destino do voo: o meio do botão na tela, medido quando há palavra no ar.
  const [to, setTo] = useState<{ x: number; y: number }>();
  useLayoutEffect(() => {
    // Em px do palco (src/web/stage.ts): a palavra voa num elemento fixo.
    const box = inAir && ref.current ? stageRect(ref.current) : undefined;
    if (box)
      setTo({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }, [inAir]);
  const wide = useWideWeb();
  return (
    <>
      <motion.button
        ref={ref}
        type="button"
        className="quick-shop-button book-match-button"
        aria-label={t.matchLabel(words.length)}
        onClick={() => setOpen(true)}
        whileTap={animated ? { scale: 0.92 } : undefined}
        key={animated ? bump : 0}
        initial={animated && bump ? { scale: 1.25 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 14 }}
      >
        <img src={wide ? BOOK_ICON_WIDE : BOOK_ICON} alt="" draggable={false} />
        <span>{t.matchShort}</span>
        {shown > 0 && <b aria-hidden="true">{shown}</b>}
      </motion.button>
      {animated &&
        to &&
        createPortal(
          <div className="book-flights" aria-hidden="true">
            <AnimatePresence>
              {flights.map((f) => (
                <motion.span
                  key={f.id}
                  className={`book-flight ${RARITY_CLASS[f.rarity] ?? "common"}`}
                  initial={{ x: f.x, y: f.y, scale: 1, opacity: 0 }}
                  animate={{
                    // Sobe um pouco antes de descer até o livro (arco).
                    x: [f.x, f.x + (to.x - f.x) * 0.35, to.x],
                    y: [f.y, Math.min(f.y, to.y) - 70, to.y],
                    scale: [1, 1.1, 0.25],
                    opacity: [0, 1, 0.9],
                  }}
                  transition={{
                    duration: FLIGHT_MS / 1000,
                    delay: f.delay,
                    ease: "easeInOut",
                    times: [0, 0.4, 1],
                  }}
                  onAnimationComplete={() => land(f.id)}
                >
                  {f.word}
                </motion.span>
              ))}
            </AnimatePresence>
          </div>,
          document.body,
        )}
      {open && <BookMatchSheet words={words} onClose={() => setOpen(false)} />}
    </>
  );
}

function BookMatchSheet({
  words,
  onClose,
}: {
  words: string[];
  onClose: () => void;
}) {
  const { cat } = useBookCatalog();
  const total = usePlayer((s) => {
    const l = cat?.lang;
    return l ? Object.keys(s.player.book?.words[l] ?? {}).length : 0;
  });
  return (
    <BottomSheet
      title={t.matchTitle}
      onClose={onClose}
      className="book-match-sheet"
    >
      {words.length ? (
        <ul className="book-result-words book-match-words">
          {words.map((w) => (
            <li key={w} className={RARITY_CLASS[cat?.words[w]?.[1] ?? 0]}>
              {cat?.words[w] && (
                <CollectionIcon
                  id={cat.collections[cat.words[w][0]]}
                  size={18}
                />
              )}
              <b>{w}</b>
              {cat?.words[w] && <RarityPill rarity={cat.words[w][1]} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="book-match-empty">{t.matchEmpty}</p>
      )}
      <p className="book-match-total">
        {t.discovered}: <b>{total}</b>
      </p>
      <Link
        to="/livro"
        state={{ from: "partida" }}
        className="button primary book-match-open"
        onClick={onClose}
      >
        {t.open}
      </Link>
    </BottomSheet>
  );
}
