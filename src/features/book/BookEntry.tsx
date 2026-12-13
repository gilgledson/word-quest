/**
 * Entradas do Grande Livro carregadas com a tela inicial e o Perfil (leves; a tela do livro fica
 * em Book.tsx, sob demanda): atalho na arte do mundo, card do Perfil e os ganchos comuns.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen } from "lucide-react";
import {
  bookStats,
  claimableRewards,
  readerLevel,
  type BookCatalog,
} from "../../game/book";
import { bookCatalog, loadBookCatalog } from "../../game/bookCatalog";
import { usePlayer } from "../../stores/player";
import { bookEnabled } from "../../services/featureFlags";
import { lang, type Lang } from "../../i18n";
import { bookT as t } from "../../i18n/book";
import "../../app/styles/book-entry.css";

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
  if (!bookEnabled()) return null;
  return (
    <Link
      to="/livro"
      className="book-home-button"
      aria-label={pending ? `${t.open} · ${t.pending(pending)}` : t.open}
    >
      <BookOpen size={22} strokeWidth={2.6} aria-hidden="true" />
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
  const stats = useMemo(() => (cat ? bookStats(book, cat) : undefined), [book, cat]);
  if (!bookEnabled() || !stats) return null;
  const lv = readerLevel(stats.found);
  return (
    <Link to="/livro" className="book-profile-card">
      <span className="book-profile-icon" aria-hidden="true">
        <BookOpen size={28} strokeWidth={2.4} />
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
