/**
 * Medição do Grande Livro (GA4; primeira descoberta e apresentação também no Clarity). Parâmetros
 * de baixa cardinalidade: nunca o texto da palavra. Com a flag desligada não sai nada de exposição
 * (só `book_unclassified` e `book_migrated`, de diagnóstico). Os de "primeira vez" usam `book.seen`
 * (vai para a nuvem): uma vez por jogador, salvo dois aparelhos offline ao mesmo tempo.
 */
import type { BookCatalog, BookState } from "../../game/book";
import { readerLevel } from "../../game/book";
import { pagesCompletedBy } from "../../game/album";
import { bookEnabled } from "../../services/featureFlags";
import { setUserProperty, track } from "../../services/telemetry";

let exposed = false;
/** `book_exposure` uma vez por abertura do app, quando o livro aparece (resultado, atalho, tela). */
export function bookExposure(place: string) {
  if (exposed || !bookEnabled()) return;
  exposed = true;
  track("book_exposure", { flag: "on", variant: "v1", place });
}
/** Só para testes. */
export const resetBookExposure = () => (exposed = false);

export const wordsBucket = (n: number) =>
  n <= 0 ? "0" : n < 25 ? "1-24" : n < 100 ? "25-99" : "100+";

/** Propriedades do usuário: livro ligado e faixa de palavras no idioma atual. */
export function bookUserProps(count: number) {
  setUserProperty("book_enabled", bookEnabled() ? "on" : "off");
  setUserProperty("book_words_bucket", wordsBucket(count));
}

/** Total de descobertas catalogadas no idioma do catálogo. */
const total = (b: BookState | undefined, cat: BookCatalog | undefined) =>
  cat
    ? Object.keys(b?.words[cat.lang] ?? {}).filter((w) => cat.words[w]).length
    : 0;

/**
 * Depois de uma jogada que mexeu no livro: marcos novos (`book_milestone_reached`, e
 * `book_collection_complete`), palavras sem catálogo (`book_unclassified`) e a primeira descoberta.
 * Devolve true se a primeira descoberta saiu agora (quem chama grava `seen`).
 */
export function trackBookPlay(
  before: BookState | undefined,
  after: BookState | undefined,
  added: string[],
  cat: BookCatalog | undefined,
  mode: string,
): boolean {
  if (!after || !added.length) return false;
  if (cat) {
    const missing = added.filter((w) => !cat.words[w]).length;
    if (missing) track("book_unclassified", { count: missing, mode });
  }
  if (!bookEnabled()) return false;
  const n = total(after, cat);
  const had = new Set(before?.earned ?? []);
  for (const id of after.earned) {
    if (had.has(id)) continue;
    const [, kind, value] = id.split(":");
    track("book_milestone_reached", { kind, value, total: n });
    if (kind === "c") track("book_collection_complete", { collection: value });
  }
  // Selo de página completa do álbum (só visual): uma vez por página, na jogada que a completou.
  if (cat)
    for (const pg of pagesCompletedBy(before, after, added, cat))
      track("book_page_complete", { collection: pg.collection, page: pg.page });
  bookUserProps(n);
  if (after.seen.includes("first_discovery")) return false;
  track("book_first_discovery", { mode, count: added.length });
  return true;
}

/** Resumo da partida com palavras novas (uma vez por partida). */
const summarized = new Set<string>();
export function trackSessionSummary(
  key: string,
  mode: string,
  words: string[],
  book: BookState | undefined,
  cat: BookCatalog,
) {
  const id = `${key}:${words.length}`;
  if (summarized.has(id) || !words.length || !bookEnabled()) return;
  summarized.add(id);
  const n = total(book, cat);
  track("book_session_summary", {
    mode,
    new: words.length,
    epic: words.filter((w) => cat.words[w]?.[1] === 3).length,
    legendary: words.filter((w) => cat.words[w]?.[1] === 4).length,
    total: n,
    level: readerLevel(n).level,
  });
}
