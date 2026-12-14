/**
 * Grande Livro das Palavras (game/book.ts): a tela do livro (/livro), a de cada coleção
 * (/livro/:colecao), a folha da palavra, o atalho da tela inicial e o card do Perfil. Tudo some com
 * a flag `book` desligada (as rotas voltam para a tela inicial). A arte da capa é provisória
 * (CSS + ícone) até chegar a definitiva.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { CalendarDays, ChevronLeft, Search } from "lucide-react";
import { CollectionIcon, RARITY_CLASS, RarityPill } from "./bookIcons";
import {
  bookReward,
  bookStats,
  claimBookReward,
  dayDate,
  emptyBook,
  nextCountMilestone,
  readerLevel,
  type BookReward,
} from "../../game/book";
import { levels, maps } from "../../data/catalog";
import { BottomSheet } from "../../components/BottomSheet";
import { CoinIcon } from "../../components/CoinIcon";
import { usePlayer } from "../../stores/player";
import { bookEnabled } from "../../services/featureFlags";
import { coinSource } from "../../services/coinFlow";
import { lang } from "../../i18n";
import { bookT as t } from "../../i18n/book";
import { Progress, useBookCatalog, usePending } from "./BookEntry";
import { bookExposure } from "./bookTrack";
import { track } from "../../services/telemetry";
import "../../app/styles/book.css";

const PAGE = 60;

function rewardLabel(r: BookReward) {
  if (r.kind === "welcome") return t.rewardWelcome;
  if (r.kind === "m") return t.rewardCount(Number(r.value));
  if (r.kind === "c")
    return t.rewardCollection(t.collections[r.value] ?? r.value);
  return r.value === "epic" ? t.rewardEpic : t.rewardLegendary;
}

function RewardList({
  rewards,
  found,
}: {
  rewards: BookReward[];
  /** Palavras descobertas (o `total` dos eventos do livro). */
  found: number;
}) {
  const update = usePlayer((s) => s.update);
  const [done, setDone] = useState<string>();
  if (!rewards.length && !done) return null;
  return (
    <section className="book-rewards" aria-label={t.toClaim}>
      <h2>{t.toClaim}</h2>
      {done && (
        <p className="book-claimed" role="status">
          {done}
        </p>
      )}
      <ul>
        {rewards.map((r) => (
          <li key={r.id}>
            <span className="book-reward-text">{rewardLabel(r)}</span>
            <button
              type="button"
              className="book-claim"
              onClick={() => {
                coinSource("livro");
                let paid = false;
                update((p) => {
                  const out = claimBookReward(p, r.id, bookEnabled());
                  paid = out !== p;
                  return out;
                });
                if (paid)
                  track("book_reward_claimed", {
                    kind: r.kind,
                    coins: r.coins,
                    total: found,
                  });
                setDone(t.claimed(r.coins));
              }}
            >
              <CoinIcon size={18} /> +{r.coins}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Capa do livro (arte do ChatGPT: docs/referencias/livro/capa-chatgpt.png). */
function BookCover({ title }: { title: string }) {
  return (
    <img
      className="book-cover"
      src="/art/livro/capa.webp"
      alt={title}
      width={150}
      height={150}
      decoding="async"
    />
  );
}

/** Tela principal do livro (/livro). */
export function BookPage() {
  const enabled = bookEnabled();
  const book = usePlayer((s) => s.player.book);
  const { cat, failed } = useBookCatalog();
  const pending = usePending();
  const stats = useMemo(
    () => (cat ? bookStats(book, cat) : undefined),
    [book, cat],
  );
  const from =
    (useLocation().state as { from?: string } | null)?.from ?? "direto";
  const update = usePlayer((s) => s.update);
  const ready = enabled && !!stats;
  useEffect(() => {
    if (!ready || !stats) return;
    bookExposure("livro");
    const first = !usePlayer
      .getState()
      .player.book?.seen.includes("first_open");
    const params = {
      from,
      total: stats.found,
      level: readerLevel(stats.found).level,
      pending: pending.length,
    };
    track(first ? "book_first_open" : "book_open", params);
    if (first)
      update((p) => {
        const b = p.book ?? emptyBook();
        return b.seen.includes("first_open")
          ? p
          : { ...p, book: { ...b, seen: [...b.seen, "first_open"].sort() } };
      });
    // Uma vez por visita à tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  if (!enabled) return <Navigate to="/" replace />;
  if (!stats || !cat)
    return (
      <div className="book-page">
        <p className="book-status">{failed ? t.failed : t.loading}</p>
      </div>
    );
  const lv = readerLevel(stats.found);
  const next = nextCountMilestone(stats.found);
  const nextCoins = bookReward(`${cat.lang}:m:${next}`)?.coins ?? 0;
  return (
    <div className="book-page book-main">
      <header className="book-head">
        <BookCover title={t.title} />
        <h1>{t.title}</h1>
        <p className="book-title-chip">
          {t.level(lv.level)} · {t.readerTitles[lv.title]}
        </p>
      </header>
      <div className="book-scroll">
        <section className="book-summary" aria-label={t.discovered}>
          <p className="book-count">
            <span>{t.discovered}</span>
            <strong>{t.ofTotal(stats.found, stats.total)}</strong>
          </p>
          <Progress value={stats.found} max={stats.total} />
          <p className="book-sub">{t.toNextLevel(lv.missing)}</p>
          {nextCoins > 0 && stats.found < stats.total && (
            <p className="book-next">
              <CoinIcon size={16} />{" "}
              {t.nextReward(next - stats.found, nextCoins)}
            </p>
          )}
          {!stats.found && <p className="book-sub">{t.empty}</p>}
        </section>
        <RewardList rewards={pending} found={stats.found} />
        <section className="book-collections" aria-label={t.collectionsTitle}>
          <h2>{t.collectionsTitle}</h2>
          <ul>
            {stats.collections.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/livro/${c.id}`}
                  className={`book-col ${c.completed ? "done" : ""}`}
                >
                  <CollectionIcon id={c.id} />
                  <span className="book-col-text">
                    <strong>{t.collections[c.id] ?? c.id}</strong>
                    <small>
                      {t.ofTotal(c.found, c.total)}
                      {c.completed && <em> · {t.completed}</em>}
                    </small>
                    <Progress value={c.found} max={c.total} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        {stats.others.length > 0 && (
          <section className="book-others" aria-label={t.others}>
            <h2>{t.others}</h2>
            <p className="book-sub">{t.othersHint}</p>
            <p className="book-others-list">{stats.others.join(" · ")}</p>
          </section>
        )}
      </div>
    </div>
  );
}

/** Uma coleção (/livro/:colecao): descobertas com filtro e busca; o resto escondido. */
export function BookCollectionPage() {
  const { colecao = "" } = useParams();
  const enabled = bookEnabled();
  const book = usePlayer((s) => s.player.book);
  const { cat, failed } = useBookCatalog();
  const [rarity, setRarity] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string>();
  const col = cat?.collections.indexOf(colecao) ?? -1;
  const data = useMemo(() => {
    if (!cat || col < 0) return undefined;
    const mine = book?.words[cat.lang] ?? {};
    const all = Object.entries(cat.words).filter(([, e]) => e[0] === col);
    const found = all
      .filter(([w]) => mine[w])
      .sort(([a, x], [b, y]) => y[1] - x[1] || a.localeCompare(b));
    const hidden = all.filter(([w]) => !mine[w]).map(([w]) => w.length);
    return { all, found, hidden: hidden.sort((a, b) => a - b) };
  }, [cat, col, book]);
  if (!enabled) return <Navigate to="/" replace />;
  if (!cat || !data)
    return (
      <div className="book-page">
        <p className="book-status">
          {failed || (cat && col < 0) ? t.failed : t.loading}
        </p>
        <Link className="button" to="/livro">
          {t.back}
        </Link>
      </div>
    );
  const q = query.trim().toUpperCase();
  const shown = data.found.filter(
    ([w, e]) => (rarity === null || e[1] === rarity) && (!q || w.includes(q)),
  );
  const filtering = rarity !== null || !!q;
  const name = t.collections[colecao] ?? colecao;
  const entry = open ? book?.words[cat.lang]?.[open] : undefined;
  return (
    <div className="book-page book-main">
      <div className="book-top">
        <header className="book-col-head">
          <Link to="/livro" className="book-back" aria-label={t.back}>
            <ChevronLeft size={26} />
          </Link>
          <CollectionIcon id={colecao} size={30} />
          <div>
            <h1>{name}</h1>
            <p>{t.ofTotal(data.found.length, data.all.length)}</p>
          </div>
        </header>
        <Progress value={data.found.length} max={data.all.length} />
        <div className="book-filters" role="group" aria-label={t.rarity}>
          <button
            type="button"
            aria-pressed={rarity === null}
            onClick={() => setRarity(null)}
          >
            {t.all}
          </button>
          {t.rarities.map((r, i) => (
            <button
              key={r}
              type="button"
              className={RARITY_CLASS[i]}
              aria-pressed={rarity === i}
              onClick={() => setRarity(rarity === i ? null : i)}
            >
              {r}
            </button>
          ))}
        </div>
        <label className="book-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder={t.search}
            aria-label={t.search}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="book-scroll">
        <ul className="book-words">
          {shown.slice(0, limit).map(([w, e]) => (
            <li key={w}>
              <button
                type="button"
                className={`book-word ${RARITY_CLASS[e[1]]}`}
                onClick={() => {
                  setOpen(w);
                  track("book_word_detail_open", {
                    rarity: e[1],
                    collection: colecao,
                    migrated: (book?.words[cat.lang]?.[w]?.[0] ?? 0) === 0,
                  });
                }}
              >
                <strong>{w}</strong>
                <RarityPill rarity={e[1]} />
              </button>
            </li>
          ))}
          {!filtering &&
            shown.length <= limit &&
            data.hidden
              .slice(0, Math.max(0, limit - shown.length))
              .map((n, i) => (
                <li key={`h${i}`}>
                  <span className="book-word hidden" aria-label={t.hidden(n)}>
                    <strong aria-hidden="true">
                      {"?".repeat(n).split("").join(" ")}
                    </strong>
                  </span>
                </li>
              ))}
        </ul>
        {filtering && !shown.length && <p className="book-sub">{t.noMatch}</p>}
        {(filtering ? shown.length : data.all.length) > limit && (
          <button
            type="button"
            className="book-more"
            onClick={() => setLimit(limit + PAGE)}
          >
            {t.showMore}
          </button>
        )}
      </div>
      {open && entry && (
        <WordSheet
          word={open}
          info={cat.words[open]}
          collection={name}
          collectionId={colecao}
          day={entry[0]}
          src={entry[1]}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}

/** Onde a palavra foi achada, legível. */
function whereFound(src: string) {
  const [kind, rest] = [src.slice(0, 1), src.slice(2)];
  if (kind === "t") return t.srcTower(Number(rest));
  if (kind === "d") return t.srcDaily;
  if (kind === "a") {
    const lv = levels.find((l) => l.id === rest);
    const world = lv && maps.find((m) => m.id === lv.world);
    if (lv && world) return t.srcLevel(world.nome, lv.number);
  }
  return "";
}

function WordSheet({
  word,
  info,
  collection,
  collectionId,
  day,
  src,
  onClose,
}: {
  word: string;
  info: [number, number, string];
  collection: string;
  collectionId: string;
  day: number;
  src: string;
  onClose: () => void;
}) {
  const where = whereFound(src);
  const date =
    day > 0
      ? new Date(`${dayDate(day)}T12:00:00`).toLocaleDateString(lang(), {
          day: "2-digit",
          month: "2-digit",
        })
      : "";
  return (
    <BottomSheet title={word} onClose={onClose} className="book-sheet">
      <div className="book-sheet-head">
        <CollectionIcon id={collectionId} size={30} />
        <div>
          <p className="book-sheet-word" aria-hidden="true">
            {word}
          </p>
          <RarityPill rarity={info[1]} />
          <p className="book-sheet-col">
            {t.collection}: <b>{collection}</b>
          </p>
        </div>
      </div>
      <p className="book-sheet-clue">
        <Search size={18} aria-hidden="true" />
        <span>
          {t.clue}: <b>{info[2]}</b>
        </span>
      </p>
      <p className="book-sheet-found">
        <CalendarDays size={18} aria-hidden="true" />
        <span>
          {day > 0 && where
            ? `${t.foundPrefix(src.slice(0, 1))} ${t.foundAt(where, date)}`
            : t.beforeUpdate}
        </span>
      </p>
    </BottomSheet>
  );
}
