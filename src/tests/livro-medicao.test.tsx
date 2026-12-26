import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emptyBook, type BookCatalog, type BookState } from "../game/book";
import { setBookCatalog } from "../game/bookCatalog";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";
import { setLang } from "../i18n";

const tracked: { name: string; params?: Record<string, unknown> }[] = [];
const props: [string, string][] = [];
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: Record<string, unknown>) =>
      tracked.push({ name, params }),
    setUserProperty: (n: string, v: string) => props.push([n, v]),
  };
});
const { BookPage, BookCollectionPage } = await import("../features/book/Book");
const { BookResult } = await import("../features/book/BookEntry");
const { trackBookPlay, resetBookExposure, wordsBucket } =
  await import("../features/book/bookTrack");
const { useBookSession } = await import("../features/book/bookSession");

const cat: BookCatalog = {
  v: 1,
  lang: "pt",
  collections: ["animals", "food"],
  worlds: ["vila"],
  words: { GATO: [0, 0, "p"], RATO: [0, 4, "p"], PAO: [1, 3, "p"] },
};
const setBook = (book: Partial<BookState>) =>
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      book: { ...emptyBook(), migrated: { adv: 1, tower: 1 }, ...book },
    },
    ready: true,
  });
const names = () => tracked.map((t) => t.name);
const words = (w: Record<string, [number, string]>) =>
  ({ pt: w }) as BookState["words"];

beforeEach(() => {
  tracked.length = 0;
  props.length = 0;
  setLang("pt");
  setBookCatalog("pt", cat);
  localStorage.setItem("wordquest.book", "1");
  resetBookExposure();
});
afterEach(() => {
  cleanup();
  localStorage.removeItem("wordquest.book");
  setBookCatalog("pt", undefined);
});

it("jogada: primeira descoberta, marcos, coleção completa e palavra sem catálogo; sem o texto", () => {
  const before = { ...emptyBook(), words: words({ GATO: [1, "a:vila-1"] }) };
  const after = {
    ...emptyBook(),
    words: words({
      GATO: [1, "a:vila-1"],
      RATO: [1, "a:vila-1"],
      XYZ: [1, "a:vila-1"],
    }),
    earned: ["pt:c:animals", "pt:first:legendary"],
  };
  expect(trackBookPlay(before, after, ["RATO", "XYZ"], cat, "adventure")).toBe(
    true,
  );
  expect(names()).toEqual([
    "book_unclassified",
    "book_milestone_reached",
    "book_collection_complete",
    "book_milestone_reached",
    "book_page_complete",
    "book_first_discovery",
  ]);
  expect(tracked[1].params).toEqual({ kind: "c", value: "animals", total: 2 });
  // GATO e RATO enchem a página 1 de Animais: selo só visual, sem moedas.
  expect(tracked[4].params).toEqual({ collection: "animals", page: 1 });
  expect(JSON.stringify(tracked)).not.toMatch(/RATO|XYZ/);
  expect(props).toContainEqual(["book_words_bucket", "1-24"]);
  // Já vista: não repete.
  tracked.length = 0;
  expect(
    trackBookPlay(
      before,
      { ...after, seen: ["first_discovery"] },
      ["RATO"],
      cat,
      "adventure",
    ),
  ).toBe(false);
  expect(names()).not.toContain("book_first_discovery");
});

it("flag desligada: só o diagnóstico de palavra sem catálogo", () => {
  localStorage.setItem("wordquest.book", "0");
  const after = {
    ...emptyBook(),
    words: words({ XYZ: [1, "t:3"] }),
    earned: ["pt:m:5"],
  };
  trackBookPlay(undefined, after, ["XYZ"], cat, "tower");
  expect(names()).toEqual(["book_unclassified"]);
});

it("resultado: exposição, resumo, objetivo e apresentação (uma vez)", () => {
  setBook({ words: words({ GATO: [1, "a:vila-1"], RATO: [1, "a:vila-1"] }) });
  useBookSession.setState({ key: "k", words: ["GATO", "RATO"] });
  const r = render(
    <MemoryRouter>
      <BookResult sessionKey="k" mode="daily" />
    </MemoryRouter>,
  );
  expect(names()).toEqual([
    "book_new_stickers_shown",
    "book_exposure",
    "book_session_summary",
    "book_next_goal_shown",
    "book_onboarding_shown",
  ]);
  expect(tracked[0].params).toEqual({ place: "resultado", count: 2 });
  expect(tracked[2].params).toEqual({
    mode: "daily",
    new: 2,
    epic: 0,
    legendary: 1,
    total: 2,
    level: 1,
  });
  r.unmount();
  tracked.length = 0;
  render(
    <MemoryRouter>
      <BookResult sessionKey="k" mode="daily" />
    </MemoryRouter>,
  );
  expect(names()).not.toContain("book_session_summary");
  expect(names()).not.toContain("book_onboarding_shown");
});

it("abrir o livro: primeira vez com a origem, depois book_open; detalhe e resgate", () => {
  setBook({ words: words({ GATO: [0, "a:vila-1"] }), earned: ["pt:m:5"] });
  const open = () =>
    render(
      <MemoryRouter
        initialEntries={[{ pathname: "/livro", state: { from: "home" } }]}
      >
        <Routes>
          <Route path="/livro" element={<BookPage />} />
          <Route path="/livro/:colecao" element={<BookCollectionPage />} />
        </Routes>
      </MemoryRouter>,
    );
  open();
  expect(tracked.find((t) => t.name === "book_first_open")?.params).toEqual({
    from: "home",
    total: 1,
    level: 1,
    pending: 1,
  });
  fireEvent.click(screen.getByRole("button", { name: /\+10/ }));
  expect(tracked.at(-1)).toEqual({
    name: "book_reward_claimed",
    params: { kind: "m", coins: 10, total: 1 },
  });
  fireEvent.click(screen.getByRole("link", { name: /Animais/ }));
  fireEvent.click(screen.getByRole("button", { name: /GATO/ }));
  expect(tracked.at(-1)).toEqual({
    name: "book_word_detail_open",
    params: { rarity: 0, collection: "animals", migrated: true, new: false },
  });
  cleanup();
  tracked.length = 0;
  open();
  expect(names()).toContain("book_open");
  expect(names()).not.toContain("book_first_open");
});

it("faixas de palavras", () => {
  expect([0, 1, 24, 25, 99, 100].map(wordsBucket)).toEqual([
    "0",
    "1-24",
    "1-24",
    "25-99",
    "25-99",
    "100+",
  ]);
});
