import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BookCollectionPage, BookPage } from "../features/book/Book";
import {
  BookHomeButton,
  BookProfileCard,
  BookResult,
} from "../features/book/BookEntry";
import {
  noteBookWords,
  resetBookSession,
  useBookSession,
} from "../features/book/bookSession";
import { Home } from "../features/pages";
import { emptyBook, type BookCatalog, type BookState } from "../game/book";
import { setBookCatalog } from "../game/bookCatalog";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import { setLang } from "../i18n";

const cat: BookCatalog = {
  v: 1,
  lang: "pt",
  collections: ["animals", "food", "science"],
  worlds: ["vila"],
  words: {
    GATO: [0, 0, "Mia no telhado"],
    RATO: [0, 4, "Foge do gato"],
    LEAO: [0, 3, "Rei da selva"],
    PAO: [1, 1, "Sai do forno"],
  },
};
const done = { adv: 1, tower: 1 } as const;
const withBook = (book: Partial<BookState>, patch: Partial<Player> = {}) =>
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      stars: { "vila-1": 1 },
      book: { ...emptyBook(), migrated: done, ...book },
      ...patch,
    },
    ready: true,
  });
const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<p>início</p>} />
        <Route path="/livro" element={<BookPage />} />
        <Route path="/livro/:colecao" element={<BookCollectionPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  setLang("pt");
  setBookCatalog("pt", cat);
  localStorage.setItem("wordquest.book", "1");
});
afterEach(() => {
  cleanup();
  localStorage.removeItem("wordquest.book");
  setBookCatalog("pt", undefined);
});

it("livro vazio: X / Y, nível 1 Aprendiz, convite e coleções sem a vazia", () => {
  withBook({});
  at("/livro");
  expect(screen.getByText("0 / 4")).toBeInTheDocument();
  expect(screen.getByText("Nível 1 · Aprendiz")).toBeInTheDocument();
  expect(screen.getByText(/Feche palavras na Aventura/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Animais/ })).toHaveAttribute(
    "href",
    "/livro/animals",
  );
  expect(screen.queryByRole("link", { name: /Ciência/ })).toBeNull();
  expect(
    screen.getByText(/Faltam 5 palavras para \+10 moedas/),
  ).toBeInTheDocument();
});

it("resgatar paga uma vez e some da lista", () => {
  withBook(
    { words: { pt: { GATO: [300, "a:vila-1"] } }, earned: ["pt:m:5"] },
    { coins: 100 },
  );
  at("/livro");
  fireEvent.click(screen.getByRole("button", { name: /\+10/ }));
  expect(usePlayer.getState().player.coins).toBe(110);
  expect(screen.queryByRole("button", { name: /\+10/ })).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("+10 moedas");
});

it("migração pendente: nada para resgatar", () => {
  withBook({ earned: ["pt:m:5"], migrated: { adv: 1 } });
  at("/livro");
  expect(screen.queryByText("Recompensas para resgatar")).toBeNull();
});

it("palavra fora do catálogo vai para Outras descobertas e não conta no total", () => {
  withBook({ words: { pt: { GATO: [1, "a:vila-1"], XYZ: [1, "a:vila-1"] } } });
  at("/livro");
  expect(screen.getByText("1 / 4")).toBeInTheDocument();
  expect(screen.getByText("Outras descobertas")).toBeInTheDocument();
  expect(screen.getByText("XYZ")).toBeInTheDocument();
});

it("coleção: descobertas com raridade, escondidas sem letras, filtro e folha da palavra", () => {
  withBook({ words: { pt: { RATO: [347, "t:6"], GATO: [0, "a:vila-1"] } } });
  at("/livro/animals");
  expect(screen.getByRole("heading", { name: "Animais" })).toBeInTheDocument();
  expect(screen.getByText("2 / 3")).toBeInTheDocument();
  expect(
    screen.getByLabelText("Palavra não descoberta, 4 letras"),
  ).toBeInTheDocument();
  expect(screen.queryByText("LEAO")).toBeNull();
  expect(screen.queryByText("Rei da selva")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Lendária" }));
  expect(screen.getByText("RATO")).toBeInTheDocument();
  expect(screen.queryByText("GATO")).toBeNull();
  expect(screen.queryByLabelText(/não descoberta/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /RATO/ }));
  expect(screen.getByRole("dialog", { name: "RATO" })).toBeInTheDocument();
  expect(screen.getByText("Foge do gato")).toBeInTheDocument();
  expect(screen.getByText(/Torre · andar 6 · 13\/12/)).toBeInTheDocument();
});

it("palavra migrada mostra 'antes desta atualização'", () => {
  withBook({ words: { pt: { GATO: [0, "a:vila-1"] } } });
  at("/livro/animals");
  fireEvent.click(screen.getByRole("button", { name: /GATO/ }));
  expect(
    screen.getByText(/Descoberta antes desta atualização/),
  ).toBeInTheDocument();
});

it("busca só nas descobertas", () => {
  withBook({ words: { pt: { GATO: [1, "a:vila-1"], RATO: [1, "a:vila-1"] } } });
  at("/livro/animals");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ga" } });
  expect(screen.getByText("GATO")).toBeInTheDocument();
  expect(screen.queryByText("RATO")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "leao" },
  });
  expect(
    screen.getByText("Nenhuma descoberta com esse filtro."),
  ).toBeInTheDocument();
});

it("flag desligada: rotas voltam ao início e entradas somem", () => {
  localStorage.setItem("wordquest.book", "0");
  withBook({ earned: ["pt:m:5"] });
  at("/livro");
  expect(screen.getByText("início")).toBeInTheDocument();
  cleanup();
  render(
    <MemoryRouter>
      <BookHomeButton />
      <BookProfileCard />
    </MemoryRouter>,
  );
  expect(screen.queryByRole("link")).toBeNull();
});

it("atalho na tela inicial com selo de pendências; card do Perfil", () => {
  withBook({ words: { pt: { GATO: [1, "a:vila-1"] } }, earned: ["pt:m:5"] });
  render(
    <MemoryRouter>
      <Home />
      <BookProfileCard />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("link", {
      name: "Abrir o Grande Livro · 1 recompensa para resgatar",
    }),
  ).toHaveAttribute("href", "/livro");
  expect(screen.getByText("1 / 4 · Aprendiz")).toBeInTheDocument();
});

it("textos em inglês", () => {
  setLang("en");
  setBookCatalog("en", { ...cat, lang: "en" });
  withBook({});
  at("/livro");
  expect(
    screen.getByRole("heading", { name: "Great Book of Words" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Level 1 · Apprentice")).toBeInTheDocument();
  setBookCatalog("en", undefined);
});

describe("resultado da partida", () => {
  const show = (key = "k") =>
    render(
      <MemoryRouter>
        <BookResult sessionKey={key} />
      </MemoryRouter>,
    );
  it("conta as palavras da partida; primeira jogada zera", () => {
    resetBookSession("k");
    const a = {
      ...emptyBook(),
      words: { pt: { GATO: [1, "a:vila-1"] } },
    } as BookState;
    expect(noteBookWords("k", "pt", emptyBook(), a)).toEqual(["GATO"]);
    expect(noteBookWords("k", "pt", a, a)).toEqual([]);
    const b = {
      ...a,
      words: { pt: { ...a.words.pt, RATO: [1, "a:vila-1"] } },
    } as BookState;
    noteBookWords("k", "pt", a, b);
    expect(useBookSession.getState().words).toEqual(["GATO", "RATO"]);
    resetBookSession("k");
    expect(useBookSession.getState().words).toEqual([]);
  });
  it("primeira vez: apresentação uma vez só; depois a linha compacta", () => {
    withBook({
      words: { pt: { GATO: [1, "a:vila-1"], RATO: [1, "a:vila-1"] } },
    });
    useBookSession.setState({ key: "k", words: ["GATO", "RATO"] });
    show();
    expect(screen.getByText("Suas primeiras descobertas!")).toBeInTheDocument();
    expect(screen.getByText("Lendária")).toBeInTheDocument();
    expect(screen.getByText("2 palavras novas")).toBeInTheDocument();
    // O catálogo de teste tem 4 palavras (sem marco de 5): o objetivo é completar Animais.
    expect(
      screen.getByText("Falta 1 palavra para completar Animais."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver meu Grande Livro" }),
    ).toHaveAttribute("href", "/livro");
    expect(usePlayer.getState().player.book!.seen).toContain("onboarding");
    cleanup();
    show();
    expect(screen.queryByText("Suas primeiras descobertas!")).toBeNull();
    expect(screen.getByText("📖 2 novas:")).toBeInTheDocument();
  });
  it("marco alcançado aparece no lugar do objetivo", () => {
    withBook({
      words: { pt: { GATO: [1, "a:vila-1"] } },
      earned: ["pt:m:5"],
      seen: ["onboarding"],
    });
    useBookSession.setState({ key: "k", words: ["GATO"] });
    show();
    expect(screen.getByText("Recompensa alcançada: +10")).toBeInTheDocument();
  });
  it("sem descobertas, de outra partida ou com a flag desligada: nada", () => {
    withBook({});
    useBookSession.setState({ key: "outra", words: ["GATO"] });
    show();
    expect(screen.queryByRole("link")).toBeNull();
    useBookSession.setState({ key: "k", words: ["GATO"] });
    localStorage.setItem("wordquest.book", "0");
    cleanup();
    show();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
