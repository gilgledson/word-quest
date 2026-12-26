/**
 * Grande Livro das Palavras (game/book.ts): a tela do livro (/livro), a de cada coleção
 * (/livro/:colecao), a folha da palavra, o atalho da tela inicial e o card do Perfil. Tudo some com
 * a flag `book` desligada (as rotas voltam para a tela inicial). A arte da capa é provisória
 * (CSS + ícone) até chegar a definitiva.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Search,
  Star,
} from "lucide-react";
import { CollectionIcon, RarityPill } from "./bookIcons";
import {
  AlbumSlot,
  AlbumSticker,
  MiniSticker,
  StickerIcon,
} from "./AlbumSticker";
import { stickerIcon } from "./stickerIcons";
import { markStickersSeen, newStickers } from "./albumSeen";
import {
  albumCollection,
  albumCollections,
  completePages,
  firstIncompletePage,
  pageStats,
  pageStickers,
  stickerPlace,
  type AlbumPageStats,
} from "../../game/album";
import {
  bookReward,
  bookStats,
  claimBookReward,
  dayDate,
  emptyBook,
  nextCountMilestone,
  readerLevel,
  type BookCatalog,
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
import "../../app/styles/book-album.css";

/** Recompensas mostradas antes de "Mostrar mais" (a lista longa escondia as coleções). */
const REWARDS_SHOWN = 3;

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
  const [all, setAll] = useState(false);
  if (!rewards.length && !done) return null;
  const shown = all ? rewards : rewards.slice(0, REWARDS_SHOWN);
  return (
    <section className="book-rewards" aria-label={t.toClaim}>
      <h2>{t.toClaim}</h2>
      {done && (
        <p className="book-claimed" role="status">
          {done}
        </p>
      )}
      <ul>
        {shown.map((r) => (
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
      {shown.length < rewards.length && (
        <button
          type="button"
          className="book-more"
          onClick={() => setAll(true)}
        >
          {t.showMore} (+{rewards.length - shown.length})
        </button>
      )}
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
        <NewStickers cat={cat} />
        <RewardList rewards={pending} found={stats.found} />
        <section className="book-collections" aria-label={t.collectionsTitle}>
          <h2>{t.collectionsTitle}</h2>
          <ul>
            {albumCollections(cat).map((ac) => {
              const c = stats.collections.find((x) => x.id === ac.id);
              if (!c) return null;
              const pages = pageStats(book, cat, ac);
              const done = completePages(pages);
              return (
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
                      <PagePips stats={pages} label={t.completePages(done)} />
                    </span>
                  </Link>
                </li>
              );
            })}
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

/** Ícones de página (um por página da coleção): dourado = completa, cheio = começada, vazio = nada. */
function PagePips({
  stats,
  label,
}: {
  stats: AlbumPageStats[];
  label: string;
}) {
  return (
    <span className="album-pips" role="img" aria-label={label}>
      {stats.map((s, i) => (
        <span
          key={i}
          className={s.complete ? "done" : s.found > 0 ? "started" : ""}
        />
      ))}
    </span>
  );
}

/** Figurinhas novas (ainda não vistas no álbum): cada uma leva à página dela. */
function NewStickers({ cat }: { cat: BookCatalog }) {
  const book = usePlayer((s) => s.player.book);
  // Lidas ao abrir a tela: ver a página marca como vista, mas a lista não muda enquanto está aberta.
  const [fresh] = useState(() => newStickers(book, cat.lang));
  const shown = fresh.filter((w) => cat.words[w]).slice(0, 8);
  useEffect(() => {
    if (shown.length)
      track("book_new_stickers_shown", { place: "livro", count: shown.length });
    // Uma vez por abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!shown.length) return null;
  return (
    <section className="book-new" aria-label={t.newStickers}>
      <h2>{t.newStickers}</h2>
      <p className="book-sub">{t.newStickersHint}</p>
      <ul className="album-minis">
        {shown.map((w, i) => {
          const place = stickerPlace(cat, w);
          const e = cat.words[w];
          if (!place) return null;
          const colName = t.collections[place.collection] ?? place.collection;
          return (
            <li key={w}>
              <Link
                to={`/livro/${place.collection}?w=${encodeURIComponent(w)}`}
                aria-label={`${t.findInAlbum(w)} · ${t.albumPlace(colName, place.page + 1)}`}
                onClick={() =>
                  track("book_new_sticker_tap", {
                    from: "livro",
                    rarity: e[1],
                    collection: place.collection,
                  })
                }
              >
                <MiniSticker
                  word={w}
                  rarity={e[1]}
                  index={i}
                  place={t.albumPlace(colName, place.page + 1)}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type PageFrom = "abertura" | "setas" | "deslize" | "pontos" | "incompleta";

/**
 * Uma coleção (/livro/:colecao) como álbum: páginas de 12 espaços numerados. Abre na página da
 * figurinha pedida (`?w=PALAVRA`, vindo de uma figurinha nova), na página pedida (`?p=3`) ou na
 * primeira página incompleta.
 */
export function BookCollectionPage() {
  const { colecao = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const enabled = bookEnabled();
  const book = usePlayer((s) => s.player.book);
  const { cat, failed } = useBookCatalog();
  const col = useMemo(
    () => (cat ? albumCollection(cat, colecao) : undefined),
    [cat, colecao],
  );
  const stats = useMemo(
    () => (cat && col ? pageStats(book, cat, col) : []),
    [book, cat, col],
  );
  const focusWord = params.get("w") ?? undefined;
  const [page, setPage] = useState<number>();
  const [from, setFrom] = useState<PageFrom>("abertura");
  // Novas ao abrir a coleção: continuam com o selo enquanto a tela estiver aberta.
  const [fresh, setFresh] = useState<Set<string>>();
  const [open, setOpen] = useState<string>();
  const touch = useRef<number | undefined>(undefined);
  const scroller = useRef<HTMLDivElement>(null);
  if (cat && col && page === undefined) {
    const asked = Number(params.get("p"));
    const placed = focusWord ? stickerPlace(cat, focusWord) : undefined;
    setPage(
      placed?.collection === col.id
        ? placed.page
        : asked >= 1 && asked <= col.pages
          ? asked - 1
          : firstIncompletePage(stats),
    );
    setFresh(new Set(newStickers(book, cat.lang)));
  }
  const current = page ?? 0;
  const list = useMemo(
    () => (col ? pageStickers(col, current) : []),
    [col, current],
  );
  useEffect(() => {
    if (!cat || !col || page === undefined) return;
    const mine = book?.words[cat.lang] ?? {};
    const s = stats[page];
    track("book_page_view", {
      collection: col.id,
      page: page + 1,
      found: s?.found ?? 0,
      total: s?.total ?? 0,
      complete: !!s?.complete,
      from,
    });
    const seenNow = list
      .filter((x) => mine[x.word] && fresh?.has(x.word))
      .map((x) => x.word);
    markStickersSeen(cat.lang, seenNow);
    // Uma vez por página mostrada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, col?.id]);
  if (!enabled) return <Navigate to="/" replace />;
  if (!cat || !col)
    return (
      <div className="book-page">
        <p className="book-status">{failed || cat ? t.failed : t.loading}</p>
        <Link className="button" to="/livro">
          {t.back}
        </Link>
      </div>
    );
  const mine = book?.words[cat.lang] ?? {};
  const name = t.collections[colecao] ?? colecao;
  const found = col.stickers.filter((s) => mine[s.word]).length;
  const done = completePages(stats);
  const ps = stats[current];
  const firstOpen = firstIncompletePage(stats);
  const go = (p: number, how: PageFrom) => {
    const next = Math.max(0, Math.min(col.pages - 1, p));
    if (next === current) return;
    setFrom(how);
    setPage(next);
    // A página nova começa do topo (no celular a grade passa da altura da tela).
    scroller.current?.scrollTo?.({ top: 0 });
    setParams({ p: String(next + 1) }, { replace: true });
  };
  const entry = open ? mine[open] : undefined;
  const first = list[0]?.n ?? 0;
  const last = list.at(-1)?.n ?? 0;
  return (
    <div className="book-page book-main album-page">
      <div className="book-top">
        <header className="book-col-head">
          <Link to="/livro" className="book-back" aria-label={t.back}>
            <ChevronLeft size={26} />
          </Link>
          <CollectionIcon id={colecao} size={30} />
          <div>
            <h1>{name}</h1>
            <p>{t.stickersOf(found, col.stickers.length)}</p>
            <p>★ {t.completePages(done)}</p>
          </div>
        </header>
      </div>
      <div className="book-scroll album-scroll" ref={scroller}>
        <div className="album-page-head">
          <h2>{t.page(current + 1, col.pages)}</h2>
          <span>{t.range(first, last)}</span>
          {firstOpen !== current && !stats[firstOpen]?.complete && (
            <button
              type="button"
              className="album-jump"
              onClick={() => {
                track("book_first_incomplete_tap", { collection: col.id });
                go(firstOpen, "incompleta");
              }}
            >
              {t.firstIncomplete}
            </button>
          )}
        </div>
        <ul
          className={`album-grid${ps?.complete ? " complete" : ""}`}
          aria-label={t.page(current + 1, col.pages)}
          onTouchStart={(e) => (touch.current = e.touches[0]?.clientX)}
          onTouchEnd={(e) => {
            const x0 = touch.current;
            const x1 = e.changedTouches[0]?.clientX;
            touch.current = undefined;
            if (x0 === undefined || x1 === undefined) return;
            if (Math.abs(x1 - x0) > 60)
              go(current + (x1 < x0 ? 1 : -1), "deslize");
          }}
        >
          {list.map((s) => (
            <li key={s.word}>
              {mine[s.word] ? (
                <AlbumSticker
                  word={s.word}
                  n={s.n}
                  rarity={s.rarity}
                  isNew={fresh?.has(s.word)}
                  focus={s.word === focusWord}
                  onOpen={() => {
                    setOpen(s.word);
                    track("book_word_detail_open", {
                      rarity: s.rarity,
                      collection: colecao,
                      migrated: (mine[s.word]?.[0] ?? 0) === 0,
                      new: !!fresh?.has(s.word),
                    });
                  }}
                />
              ) : (
                <AlbumSlot n={s.n} letters={[...s.word].length} />
              )}
            </li>
          ))}
        </ul>
        <p className={`album-page-foot${ps?.complete ? " done" : ""}`}>
          <Star
            size={22}
            fill="currentColor"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>
            {ps?.complete
              ? t.pageDone
              : `${t.pageProgress(ps?.found ?? 0, ps?.total ?? 0)}. ${t.toSeal((ps?.total ?? 0) - (ps?.found ?? 0))}`}
          </span>
        </p>
        <nav className="album-pager" aria-label={t.pages}>
          <button
            type="button"
            aria-label={t.prevPage}
            disabled={current === 0}
            onClick={() => go(current - 1, "setas")}
          >
            <ChevronLeft size={24} aria-hidden="true" />
          </button>
          {col.pages <= 12 ? (
            <span className="album-dots">
              {stats.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={t.goToPage(i + 1)}
                  aria-current={i === current ? "page" : undefined}
                  className={s.complete ? "done" : ""}
                  onClick={() => go(i, "pontos")}
                />
              ))}
            </span>
          ) : (
            <span className="album-count">
              {current + 1} / {col.pages}
            </span>
          )}
          <button
            type="button"
            aria-label={t.nextPage}
            disabled={current >= col.pages - 1}
            onClick={() => go(current + 1, "setas")}
          >
            <ChevronRight size={24} aria-hidden="true" />
          </button>
        </nav>
        {col.stickers.some((s) => stickerIcon(cat.lang, s.word)) && (
          <p className="album-credit">{t.iconsCredit}</p>
        )}
      </div>
      {open && entry && (
        <WordSheet
          word={open}
          info={cat.words[open]}
          number={list.find((s) => s.word === open)?.n}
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
  number,
  collection,
  collectionId,
  day,
  src,
  onClose,
}: {
  word: string;
  info: BookCatalog["words"][string];
  /** Número da figurinha no álbum. */
  number?: number;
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
  const icon = stickerIcon(lang(), word);
  return (
    <BottomSheet title={word} onClose={onClose} className="book-sheet">
      <div className="book-sheet-head">
        {icon ? (
          <StickerIcon src={icon} className="book-sheet-icon" />
        ) : (
          <CollectionIcon id={collectionId} size={30} />
        )}
        <div>
          <p className="book-sheet-word" aria-hidden="true">
            {word}
          </p>
          <RarityPill rarity={info[1]} />
          <p className="book-sheet-col">
            {t.collection}: <b>{collection}</b>
            {number ? ` · ${t.number(number)}` : ""}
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
