import type { Lang } from "../i18n";
import type { BookCatalog } from "./book";
import type { TowerStock } from "./tower";

/**
 * Catálogos do Grande Livro (src/data/livro/<idioma>.json, ~35 KB cada), carregados sob demanda
 * como o estoque da Torre: ficam fora do pacote principal. Uma falha não quebra nada: o livro só
 * conta e mostra o que tiver catálogo, e a palavra registrada sem catálogo entra depois.
 */
const cache: Partial<Record<Lang, BookCatalog>> = {};
const loading: Partial<Record<Lang, Promise<BookCatalog | undefined>>> = {};

export const bookCatalog = (l: Lang): BookCatalog | undefined => cache[l];
export const bookCatalogs = () => ({ ...cache });

export function loadBookCatalog(l: Lang): Promise<BookCatalog | undefined> {
  if (cache[l]) return Promise.resolve(cache[l]);
  return (loading[l] ??= (
    l === "es"
      ? import("../data/livro/es.json")
      : l === "fr"
        ? import("../data/livro/fr.json")
        : l === "en"
          ? import("../data/livro/en.json")
          : import("../data/livro/pt.json")
  )
    .then((m) => (cache[l] = m.default as unknown as BookCatalog))
    .catch(() => {
      delete loading[l];
      return undefined;
    }));
}

/** Só para testes: troca o catálogo de um idioma. */
export function setBookCatalog(l: Lang, c: BookCatalog | undefined) {
  if (c) cache[l] = c;
  else delete cache[l];
}

/**
 * Estoques da Torre de todos os idiomas, só para a migração (o estoque em uso fica em
 * data/tower.ts, preso ao idioma atual). `undefined` se algum falhar: a migração tenta de novo.
 */
export async function loadAllTowerStocks(): Promise<
  Partial<Record<Lang, TowerStock>> | undefined
> {
  try {
    const [pt, es, en, fr] = await Promise.all([
      import("../data/tower.json"),
      import("../data/es/tower.json"),
      import("../data/en/tower.json"),
      import("../data/fr/tower.json"),
    ]);
    return {
      pt: pt.default as TowerStock,
      es: es.default as TowerStock,
      en: en.default as TowerStock,
      fr: fr.default as TowerStock,
    };
  } catch {
    return undefined;
  }
}
