import { afterEach, describe, expect, it } from "vitest";
import pt from "../data/livro/pt.json";
import es from "../data/livro/es.json";
import en from "../data/livro/en.json";
import {
  ALBUM_PAGE,
  albumCollections,
  firstIncompletePage,
  numberStickers,
  pageStats,
  pagesCompletedBy,
  stickerPlace,
} from "../game/album";
import { emptyBook, type BookCatalog, type BookState } from "../game/book";
import { bookCatalogErrors } from "../content/bookCheck";
import {
  localToday,
  markStickersSeen,
  newStickers,
  resetAlbumSeen,
} from "../features/book/albumSeen";

const catalogs = { pt, es, en } as unknown as Record<string, BookCatalog>;

describe("números fixos nos catálogos", () => {
  for (const [lang, cat] of Object.entries(catalogs))
    it(`${lang}: toda palavra tem número; 1…N sem repetir em cada coleção`, () => {
      expect(bookCatalogErrors(cat)).toEqual([]);
      const byCol = new Map<number, number[]>();
      for (const e of Object.values(cat.words)) {
        expect(Number.isInteger(e[3])).toBe(true);
        byCol.set(e[0], [...(byCol.get(e[0]) ?? []), e[3]!]);
      }
      for (const nums of byCol.values())
        expect([...nums].sort((a, b) => a - b)).toEqual(
          nums.map((_, i) => i + 1),
        );
    });

  it("catálogo publicado sem número (conteúdo antigo) dá os mesmos números do embutido", () => {
    for (const cat of Object.values(catalogs)) {
      const old: BookCatalog = {
        ...cat,
        words: Object.fromEntries(
          Object.entries(cat.words).map(([w, e]) => [
            w,
            [e[0], e[1], e[2]] as BookCatalog["words"][string],
          ]),
        ),
      };
      const a = albumCollections(cat).map((c) =>
        c.stickers.map((s) => `${s.n}${s.word}`),
      );
      const b = albumCollections(old).map((c) =>
        c.stickers.map((s) => `${s.n}${s.word}`),
      );
      expect(b).toEqual(a);
    }
  });

  it("as mesmas 14 coleções, na mesma ordem, nos três idiomas", () => {
    expect(es.collections).toEqual(pt.collections);
    expect(en.collections).toEqual(pt.collections);
    for (const cat of Object.values(catalogs))
      expect(albumCollections(cat).map((c) => c.id)).toEqual(pt.collections);
  });
});

describe("numeração e páginas", () => {
  it("palavra sem número entra no fim da coleção, em ordem alfabética", () => {
    const list = numberStickers([
      ["ZEBRA", [0, 0, "p", 1]],
      ["BOI", [0, 0, "p"]],
      ["ANTA", [0, 1, "p"]],
      ["GATO", [0, 0, "p", 2]],
    ]);
    expect(list.map((s) => `${s.n}:${s.word}`)).toEqual([
      "1:ZEBRA",
      "2:GATO",
      "3:ANTA",
      "4:BOI",
    ]);
  });

  const cat: BookCatalog = {
    v: 1,
    lang: "pt",
    collections: ["animals", "food"],
    worlds: [],
    words: Object.fromEntries([
      ...Array.from({ length: 14 }, (_, i) => [
        `B${String.fromCharCode(65 + i)}`,
        [0, 0, "p", i + 1],
      ]),
      ["PAO", [1, 2, "p", 1]],
    ]) as BookCatalog["words"],
  };
  const book = (words: string[]): BookState => ({
    ...emptyBook(),
    words: {
      pt: Object.fromEntries(words.map((w) => [w, [1, "a:vila-1"]])),
    },
  });

  it("páginas de 12, progresso por página e primeira incompleta", () => {
    const [animals] = albumCollections(cat);
    expect(ALBUM_PAGE).toBe(12);
    expect(animals.pages).toBe(2);
    const first12 = animals.stickers.slice(0, 12).map((s) => s.word);
    const stats = pageStats(book(first12), cat, animals);
    expect(stats).toEqual([
      { found: 12, total: 12, complete: true },
      { found: 0, total: 2, complete: false },
    ]);
    expect(firstIncompletePage(stats)).toBe(1);
    expect(stickerPlace(cat, "BN")).toEqual({
      collection: "animals",
      page: 1,
      n: 14,
    });
    expect(stickerPlace(cat, "XYZ")).toBeUndefined();
  });

  it("página completa: só a que a jogada completou, uma vez", () => {
    const [animals] = albumCollections(cat);
    const words = animals.stickers.map((s) => s.word);
    const before = book([...words.slice(0, 11), "BN"]);
    const after = book([...words.slice(0, 12), "BN"]);
    expect(pagesCompletedBy(before, after, [words[11]], cat)).toEqual([
      { collection: "animals", page: 1 },
    ]);
    // Já estava completa: nada.
    expect(pagesCompletedBy(after, after, [words[11]], cat)).toEqual([]);
    // Coleção de 1 figurinha completa a página dela.
    expect(pagesCompletedBy(undefined, book(["PAO"]), ["PAO"], cat)).toEqual([
      { collection: "food", page: 1 },
    ]);
  });

  it("validação: número repetido na coleção ou não inteiro reprova", () => {
    const bad = {
      ...cat,
      words: { ...cat.words, BZ: [0, 0, "p", 3] },
    };
    expect(bookCatalogErrors(bad)).toEqual(["livro: número de BZ inválido"]);
    expect(
      bookCatalogErrors({ ...cat, words: { X: [0, 0, "p", 1.5] } }),
    ).toEqual(["livro: número de X inválido"]);
  });
});

describe("figurinhas novas (só neste aparelho)", () => {
  afterEach(resetAlbumSeen);
  const at = (date: string) =>
    Math.round((Date.parse(date) - Date.UTC(2026, 0, 1)) / 864e5) + 1;

  it("só as descobertas desde que o álbum chegou, menos as migradas e as vistas", () => {
    const today = localToday();
    const b: BookState = {
      ...emptyBook(),
      words: {
        pt: {
          VELHA: [at("2026-12-01"), "a:vila-1"],
          MIGRADA: [0, "a:vila-1"],
          HOJE: [at(today), "a:vila-2"],
          OUTRA: [at(today), "t:3"],
        },
      },
    };
    expect(newStickers(b, "pt")).toEqual(["HOJE", "OUTRA"]);
    markStickersSeen("pt", ["HOJE"]);
    expect(newStickers(b, "pt")).toEqual(["OUTRA"]);
    // Cada idioma tem o seu.
    expect(newStickers({ ...b, words: { es: b.words.pt } }, "es")).toEqual([
      "HOJE",
      "OUTRA",
    ]);
  });

  it("localStorage estragado não quebra", () => {
    localStorage.setItem("wordquest.album.seen", "{");
    expect(newStickers(emptyBook(), "pt")).toEqual([]);
  });
});
