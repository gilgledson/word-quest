import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it } from "vitest";
import { BookCollectionPage, BookPage } from "../features/book/Book";
import { BookHomeButton, BookProfileCard } from "../features/book/BookEntry";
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
  expect(screen.getByRole("link", { name: /Animais/ })).toHaveAttribute("href", "/livro/animals");
  expect(screen.queryByRole("link", { name: /Ciência/ })).toBeNull();
  expect(screen.getByText(/Faltam 5 palavras para \+10 moedas/)).toBeInTheDocument();
});

it("resgatar paga uma vez e some da lista", () => {
  withBook({ words: { pt: { GATO: [300, "a:vila-1"] } }, earned: ["pt:m:5"] }, { coins: 100 });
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
  expect(screen.getByLabelText("Palavra não descoberta, 4 letras")).toBeInTheDocument();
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
  expect(screen.getByText("Descoberta antes desta atualização")).toBeInTheDocument();
});

it("busca só nas descobertas", () => {
  withBook({ words: { pt: { GATO: [1, "a:vila-1"], RATO: [1, "a:vila-1"] } } });
  at("/livro/animals");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ga" } });
  expect(screen.getByText("GATO")).toBeInTheDocument();
  expect(screen.queryByText("RATO")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "leao" } });
  expect(screen.getByText("Nenhuma descoberta com esse filtro.")).toBeInTheDocument();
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
    screen.getByRole("link", { name: "Abrir o Grande Livro · 1 recompensa para resgatar" }),
  ).toHaveAttribute("href", "/livro");
  expect(screen.getByText("1 / 4 · Aprendiz")).toBeInTheDocument();
});

it("textos em inglês", () => {
  setLang("en");
  setBookCatalog("en", { ...cat, lang: "en" });
  withBook({});
  at("/livro");
  expect(screen.getByRole("heading", { name: "Great Book of Words" })).toBeInTheDocument();
  expect(screen.getByText("Level 1 · Apprentice")).toBeInTheDocument();
  setBookCatalog("en", undefined);
});
