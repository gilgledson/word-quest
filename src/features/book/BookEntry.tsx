/**
 * Entradas do Grande Livro carregadas com a tela inicial e o Perfil (leves; a tela do livro fica
 * em Book.tsx, sob demanda): atalho na arte do mundo, card do Perfil e os ganchos comuns.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  bookStats,
  claimableRewards,
  nextBookGoal,
  nextCountMilestone,
  readerLevel,
  type BookCatalog,
  type BookGoal,
} from "../../game/book";
import { useBookSession } from "./bookSession";
import { MiniSticker } from "./AlbumSticker";
import { stickerPlace } from "../../game/album";
import { CoinIcon } from "../../components/CoinIcon";
import { bookExposure, trackSessionSummary } from "./bookTrack";
import { track } from "../../services/telemetry";
import { bookCatalog, loadBookCatalog } from "../../game/bookCatalog";
import { usePlayer } from "../../stores/player";
import { bookEnabled } from "../../services/featureFlags";
import { lang, type Lang } from "../../i18n";
import { bookT as t } from "../../i18n/book";
import "../../app/styles/book-entry.css";
import "../../app/styles/book-album.css";

/** Ícone do livro (arte do ChatGPT: docs/referencias/livro/icone-chatgpt.png). */
const BOOK_ICON = "/art/livro/icone.webp";

/** Catálogo do idioma atual: o que já está em memória ou carregado sob demanda. */
export function useBookCatalog(l: Lang = lang()) {
  const [cat, setCat] = useState<BookCatalog | undefined>(() => bookCatalog(l));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (cat?.lang === l) return;
    let alive = true;
    void loadBookCatalog(l).then((c) => {
      if (!alive) return;
      if (c) setCat(c);
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [l, cat]);
  return { cat: cat?.lang === l ? cat : undefined, failed };
}

/** Recompensas a resgatar no idioma atual (e o presente de boas-vindas). */
export function usePending() {
  const book = usePlayer((s) => s.player.book);
  const l = lang();
  return useMemo(
    () =>
      claimableRewards(book).filter(
        (r) => r.kind === "welcome" || r.lang === l,
      ),
    [book, l],
  );
}

export function Progress({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <span className="book-bar" aria-hidden="true">
      <span style={{ width: `${pct}%` }} />
    </span>
  );
}

/** Atalho da tela inicial (no canto da arte do mundo), com selo quando há o que resgatar. */
export function BookHomeButton() {
  const pending = usePending().length;
  const enabled = bookEnabled();
  useEffect(() => {
    if (enabled) bookExposure("home");
  }, [enabled]);
  if (!enabled) return null;
  return (
    <Link
      to="/livro"
      state={{ from: "home" }}
      className="book-home-button"
      aria-label={pending ? `${t.open} · ${t.pending(pending)}` : t.open}
    >
      <img src={BOOK_ICON} alt="" width={44} height={44} decoding="async" />
      {pending > 0 && (
        <span className="book-badge" aria-hidden="true">
          {pending}
        </span>
      )}
    </Link>
  );
}

/** Card compacto do Perfil (aba Resumo). */
export function BookProfileCard() {
  const book = usePlayer((s) => s.player.book);
  const { cat } = useBookCatalog();
  const pending = usePending().length;
  const stats = useMemo(
    () => (cat ? bookStats(book, cat) : undefined),
    [book, cat],
  );
  if (!bookEnabled() || !stats) return null;
  const lv = readerLevel(stats.found);
  return (
    <Link to="/livro" state={{ from: "perfil" }} className="book-profile-card">
      <span className="book-profile-icon" aria-hidden="true">
        <img src={BOOK_ICON} alt="" width={52} height={52} decoding="async" />
      </span>
      <span className="book-profile-text">
        <strong>{t.title}</strong>
        <small>
          {t.cardText(stats.found, stats.total, t.readerTitles[lv.title])}
        </small>
        <Progress value={stats.found} max={stats.total} />
        {pending > 0 && <em>{t.pending(pending)}</em>}
      </span>
    </Link>
  );
}

/**
 * Figurinhas novas da partida: entram com uma animação curta (CSS, sem esperar nada) e cada uma
 * leva à página dela no álbum. Nenhum toque é obrigatório.
 */
function ResultStickers({ words, cat }: { words: string[]; cat: BookCatalog }) {
  const list = words.filter((w) => cat.words[w]).slice(0, 6);
  useEffect(() => {
    if (list.length)
      track("book_new_stickers_shown", {
        place: "resultado",
        count: list.length,
      });
    // Uma vez por resultado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!list.length) return null;
  return (
    <ul className="album-minis">
      {list.map((w, i) => {
        const e = cat.words[w];
        const place = stickerPlace(cat, w);
        if (!place) return null;
        const label = t.albumPlace(
          t.collections[place.collection] ?? place.collection,
          place.page + 1,
        );
        return (
          <li key={w}>
            <Link
              to={`/livro/${place.collection}?w=${encodeURIComponent(w)}`}
              state={{ from: "resultado" }}
              aria-label={`${t.findInAlbum(w)} · ${label}`}
              onClick={() =>
                track("book_new_sticker_tap", {
                  from: "resultado",
                  rarity: e[1],
                  collection: place.collection,
                })
              }
            >
              <MiniSticker word={w} rarity={e[1]} index={i} place={label} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function goalText(g: BookGoal | undefined) {
  if (!g) return "";
  if (g.kind === "m") return t.goalCount(g.remaining, g.coins);
  if (g.kind === "c")
    return t.goalCollection(
      t.collections[g.collection] ?? g.collection,
      g.remaining,
    );
  return t.goalLevel(g.remaining, g.level);
}

/**
 * Seção do Grande Livro no resultado da partida. Na primeira vez com descobertas, "Suas primeiras
 * descobertas!" com até 4 palavras, a barra até a próxima recompensa e o link para o livro (uma vez
 * só: `book.seen` "onboarding"). Depois, uma linha compacta. Sem descobertas, nada.
 */
export function BookResult({
  sessionKey,
  mode = "adventure",
}: {
  sessionKey: string;
  mode?: string;
}) {
  const session = useBookSession();
  const book = usePlayer((s) => s.player.book);
  const update = usePlayer((s) => s.update);
  const { cat } = useBookCatalog();
  const pending = usePending();
  const words = session.key === sessionKey ? session.words : [];
  // Decide uma vez por resultado se é a apresentação (marcar "visto" não troca a tela aberta).
  const [first] = useState(() => !book?.seen.includes("onboarding"));
  const show = bookEnabled() && words.length > 0 && !!cat;
  const goalNow = show && cat ? nextBookGoal(book, cat) : undefined;
  useEffect(() => {
    if (!show || !cat) return;
    bookExposure("resultado");
    trackSessionSummary(sessionKey, mode, words, book, cat);
    if (goalNow)
      track("book_next_goal_shown", {
        kind: goalNow.kind,
        remaining: goalNow.remaining,
      });
    if (first) track("book_onboarding_shown", { mode, count: words.length });
    // Uma vez por resultado aberto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);
  useEffect(() => {
    if (!show || !first) return;
    update((p) =>
      p.book && !p.book.seen.includes("onboarding")
        ? {
            ...p,
            book: { ...p.book, seen: [...p.book.seen, "onboarding"].sort() },
          }
        : p,
    );
  }, [show, first, update]);
  if (!show || !cat) return null;
  const goal = nextBookGoal(book, cat);
  const reward = pending.find((r) => r.kind !== "welcome");
  const known = words.filter((w) => cat.words[w]);
  if (!first)
    return (
      <section className="book-result compact" aria-label={t.newStickers}>
        <Link
          to="/livro"
          state={{ from: "resultado" }}
          className="book-result-head"
        >
          <b>{t.compact(words.length)}</b>
          <small>{reward ? t.reached(reward.coins) : goalText(goal)}</small>
        </Link>
        <ResultStickers words={words} cat={cat} />
      </section>
    );
  const found = bookStats(book, cat).found;
  const next = nextCountMilestone(found);
  const prev =
    [0, 5, 10, 25, 50, 75, 100].filter((n) => n <= found).at(-1) ?? 0;
  const base = found >= 100 ? next - 25 : prev;
  return (
    <section className="book-result first" aria-label={t.firstTitle}>
      <strong className="book-result-title">{t.firstTitle}</strong>
      <small>{t.firstText}</small>
      <ResultStickers words={known.length ? known : words} cat={cat} />
      <small>{t.newWords(words.length)}</small>
      <span className="book-result-bar">
        <Progress value={found - base} max={next - base} />
        <CoinIcon size={20} />
      </span>
      <small className="book-result-goal">
        {reward ? t.reached(reward.coins) : goalText(goal)}
      </small>
      <Link
        to="/livro"
        state={{ from: "onboarding" }}
        className="book-result-link"
      >
        {t.seeBook}
      </Link>
    </section>
  );
}
