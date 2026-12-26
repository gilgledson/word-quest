/**
 * Álbum do Grande Livro: cada palavra do catálogo é uma figurinha com número fixo na coleção, e as
 * coleções são divididas em páginas de ALBUM_PAGE espaços. Módulo puro (sem React nem armazenamento).
 *
 * O número vem do catálogo (4º campo de cada palavra, gerado por scripts/livro-palavras.mjs: nunca
 * muda, palavra nova entra no fim da coleção). Catálogo publicado antes dos números (sem o 4º
 * campo) recebe aqui a mesma regra do script: ordem alfabética dentro da coleção, depois do maior
 * número que já existir. As páginas seguem a ordem dos números; o selo de página completa é só
 * visual (nenhuma moeda).
 */
import type { BookCatalog, BookState } from "./book";

/** Espaços por página do álbum. */
export const ALBUM_PAGE = 12;

export interface AlbumSticker {
  word: string;
  /** Número fixo da figurinha na coleção (1, 2, 3…). */
  n: number;
  rarity: number;
}
export interface AlbumCollection {
  id: string;
  /** Índice da coleção no catálogo. */
  index: number;
  /** Figurinhas na ordem do álbum (pelo número). */
  stickers: AlbumSticker[];
  pages: number;
}

const cache = new WeakMap<BookCatalog, AlbumCollection[]>();

/** Números das figurinhas de uma coleção: os do catálogo e, para quem não tem, a regra do script. */
export function numberStickers(
  entries: [word: string, e: BookCatalog["words"][string]][],
): AlbumSticker[] {
  const numbered: AlbumSticker[] = [];
  const rest: AlbumSticker[] = [];
  for (const [word, e] of entries) {
    const n = e[3];
    if (Number.isInteger(n) && (n as number) > 0)
      numbered.push({ word, n: n as number, rarity: e[1] });
    else rest.push({ word, n: 0, rarity: e[1] });
  }
  let max = numbered.reduce((m, s) => Math.max(m, s.n), 0);
  rest.sort((a, b) => a.word.localeCompare(b.word));
  for (const s of rest) s.n = ++max;
  return [...numbered, ...rest].sort(
    (a, b) => a.n - b.n || a.word.localeCompare(b.word),
  );
}

/** Coleções do álbum (só as que têm palavras), na ordem do catálogo. */
export function albumCollections(cat: BookCatalog): AlbumCollection[] {
  const hit = cache.get(cat);
  if (hit) return hit;
  const byCol = cat.collections.map(
    () => [] as [string, BookCatalog["words"][string]][],
  );
  for (const [w, e] of Object.entries(cat.words)) byCol[e[0]]?.push([w, e]);
  const out = cat.collections
    .map((id, index) => {
      const stickers = numberStickers(byCol[index]);
      return {
        id,
        index,
        stickers,
        pages: Math.ceil(stickers.length / ALBUM_PAGE),
      };
    })
    .filter((c) => c.stickers.length > 0);
  cache.set(cat, out);
  return out;
}

export const albumCollection = (cat: BookCatalog, id: string) =>
  albumCollections(cat).find((c) => c.id === id);

/** Figurinhas de uma página (0 = primeira). */
export const pageStickers = (col: AlbumCollection, page: number) =>
  col.stickers.slice(page * ALBUM_PAGE, (page + 1) * ALBUM_PAGE);

/** Página (0 = primeira) e coleção de uma palavra; undefined se não estiver no catálogo. */
export function stickerPlace(
  cat: BookCatalog,
  word: string,
): { collection: string; page: number; n: number } | undefined {
  const e = cat.words[word];
  if (!e) return undefined;
  const col = albumCollections(cat).find((c) => c.index === e[0]);
  const i = col ? col.stickers.findIndex((s) => s.word === word) : -1;
  if (!col || i < 0) return undefined;
  return {
    collection: col.id,
    page: Math.floor(i / ALBUM_PAGE),
    n: col.stickers[i].n,
  };
}

export interface AlbumPageStats {
  found: number;
  total: number;
  complete: boolean;
}
/** Progresso de cada página da coleção. */
export function pageStats(
  book: BookState | undefined,
  cat: BookCatalog,
  col: AlbumCollection,
): AlbumPageStats[] {
  const mine = book?.words[cat.lang] ?? {};
  return Array.from({ length: col.pages }, (_, p) => {
    const list = pageStickers(col, p);
    const found = list.filter((s) => mine[s.word]).length;
    return { found, total: list.length, complete: found === list.length };
  });
}

/** Primeira página incompleta (0 = primeira); a última se todas estiverem completas. */
export function firstIncompletePage(stats: AlbumPageStats[]) {
  const i = stats.findIndex((s) => !s.complete);
  return i < 0 ? Math.max(0, stats.length - 1) : i;
}

/**
 * Páginas que as palavras de `added` acabaram de completar ("animals:2", página contada de 1):
 * completas em `after` e incompletas em `before`.
 */
export function pagesCompletedBy(
  before: BookState | undefined,
  after: BookState | undefined,
  added: string[],
  cat: BookCatalog,
): { collection: string; page: number }[] {
  const had = before?.words[cat.lang] ?? {};
  const now = after?.words[cat.lang] ?? {};
  const seen = new Set<string>();
  const out: { collection: string; page: number }[] = [];
  for (const w of added) {
    const place = stickerPlace(cat, w);
    if (!place) continue;
    const id = `${place.collection}:${place.page}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const col = albumCollection(cat, place.collection)!;
    const list = pageStickers(col, place.page);
    if (list.every((s) => now[s.word]) && !list.every((s) => had[s.word]))
      out.push({ collection: place.collection, page: place.page + 1 });
  }
  return out;
}

/** Quantas páginas completas a coleção tem. */
export const completePages = (stats: AlbumPageStats[]) =>
  stats.filter((s) => s.complete).length;
