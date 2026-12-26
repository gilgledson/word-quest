import {
  BOOK_LANGS,
  finalizeMigration,
  migrateAdventure,
  migrateTower,
  migrationDone,
  refreshEarned,
  type BookCatalog,
  type BookState,
} from "../game/book";
import { loadAllTowerStocks, loadBookCatalog } from "../game/bookCatalog";
import { towerGrid } from "../game/tower";
import type { Lang } from "../i18n";
import { usePlayer } from "../stores/player";
import { reportError, track } from "./telemetry";
import { bookUserProps } from "../features/book/bookTrack";
import { contentLang } from "../i18n";

function refreshAll(
  book: BookState | undefined,
  cats: Partial<Record<Lang, BookCatalog>>,
) {
  let b = book;
  for (const l of BOOK_LANGS) b = refreshEarned(b, cats[l]);
  return b;
}

/**
 * Ao abrir o app (depois do hydrate): carrega os catálogos, migra o `wordsFound` antigo para o
 * livro (Aventura primeiro; a Torre quando os três estoques carregarem) e atualiza os marcos.
 * Silencioso (sem eventos de descoberta) e isolado: qualquer falha fica para a próxima abertura.
 */
export async function syncBook() {
  try {
    const loaded = await Promise.all(BOOK_LANGS.map(loadBookCatalog));
    const cats: Partial<Record<Lang, BookCatalog>> = {};
    BOOK_LANGS.forEach((l, i) => loaded[i] && (cats[l] = loaded[i]));
    const { update } = usePlayer.getState();
    const all = BOOK_LANGS.every((l) => cats[l]);
    if (all && !usePlayer.getState().player.book?.migrated?.adv)
      update((p) => ({
        ...p,
        book: migrateAdventure(p.book, p.wordsFound ?? {}, cats),
      }));
    if (all && !usePlayer.getState().player.book?.migrated?.tower) {
      const stocks = await loadAllTowerStocks();
      if (stocks)
        update((p) => {
          const seed = p.tower?.seed;
          return {
            ...p,
            book: migrateTower(
              p.book,
              p.wordsFound ?? {},
              seed === undefined
                ? undefined
                : (l, floor, attempt) => {
                    const stock = stocks[l];
                    return stock
                      ? towerGrid(stock, floor, attempt, seed)
                      : undefined;
                  },
              cats,
            ),
          };
        });
    }
    update((p) => {
      let book = p.book;
      if (book && migrationDone(book)) {
        const had = book.gift;
        book = finalizeMigration(book, cats);
        if (!had && book.gift)
          track("book_migrated", {
            words: Object.values(book.gift.covers).reduce(
              (a, n) => a + (n ?? 0),
              0,
            ),
            coins: book.gift.coins,
          });
      }
      book = refreshAll(book, cats);
      return book === p.book ? p : { ...p, book };
    });
    const cat = cats[contentLang()];
    const b = usePlayer.getState().player.book;
    bookUserProps(
      cat
        ? Object.keys(b?.words[cat.lang] ?? {}).filter((w) => cat.words[w])
            .length
        : 0,
    );
  } catch (error) {
    reportError(error);
  }
}
