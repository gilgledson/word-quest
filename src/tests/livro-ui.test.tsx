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
import {
  bookDay,
  emptyBook,
  type BookCatalog,
  type BookState,
} from "../game/book";
import {
  localToday,
  newStickers,
  resetAlbumSeen,
} from "../features/book/albumSeen";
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

it("coleção como álbum: figurinhas numeradas, espaço vazio sem pista e folha da palavra", () => {
  withBook({ words: { pt: { RATO: [347, "t:6"], GATO: [0, "a:vila-1"] } } });
  at("/livro/animals");
  expect(screen.getByRole("heading", { name: "Animais" })).toBeInTheDocument();
  expect(screen.getByText("2 de 3 figurinhas")).toBeInTheDocument();
  expect(screen.getByText("★ 0 páginas completas")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Página 1 de 1" })).toBeVisible();
  // Catálogo sem números: ordem alfabética na coleção (GATO 1, LEAO 2, RATO 3).
  expect(
    screen.getByRole("img", {
      name: "Figurinha 2, ainda não encontrada, 4 letras",
    }),
  ).toBeInTheDocument();
  expect(screen.queryByText("LEAO")).toBeNull();
  expect(screen.queryByText("Rei da selva")).toBeNull();
  expect(
    screen.getByText(
      "2 de 3 nesta página. Falta 1 para o selo de página completa.",
    ),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Figurinha 3: RATO, Lendária" }),
  );
  expect(screen.getByRole("dialog", { name: "RATO" })).toBeInTheDocument();
  expect(screen.getByText("Foge do gato")).toBeInTheDocument();
  expect(screen.getByText(/nº 3/)).toBeInTheDocument();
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

describe("páginas do álbum", () => {
  // 30 animais (3 páginas de 12): A01…A30, números fixos do catálogo.
  const big: BookCatalog = {
    v: 1,
    lang: "pt",
    collections: ["animals"],
    worlds: ["vila"],
    words: Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [
        `A${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`,
        [0, i % 5, "p", i + 1] as [number, number, string, number],
      ]),
    ),
  };
  const all = Object.keys(big.words);
  beforeEach(() => {
    setBookCatalog("pt", big);
    resetAlbumSeen();
  });
  const found = (list: string[], day = 0) =>
    Object.fromEntries(list.map((w) => [w, [day, "a:vila-1"]])) as Record<
      string,
      [number, string]
    >;

  it("abre na primeira página incompleta e navega pelas setas e pontos", () => {
    withBook({ words: { pt: found(all.slice(0, 12)) } });
    at("/livro/animals");
    expect(
      screen.getByRole("heading", { name: "Página 2 de 3" }),
    ).toBeVisible();
    expect(screen.getByText("nº 13 a 24")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Página anterior" }));
    expect(
      screen.getByRole("heading", { name: "Página 1 de 3" }),
    ).toBeVisible();
    expect(screen.getByText("Página completa!")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Primeira página incompleta" }),
    );
    expect(
      screen.getByRole("heading", { name: "Página 2 de 3" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Ir para a página 3" }));
    expect(screen.getByText("nº 25 a 30")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Próxima página" }),
    ).toBeDisabled();
  });

  it("?w= abre a página da figurinha; nova tem selo e fica vista depois", () => {
    const today = bookDay(localToday());
    withBook({
      words: {
        pt: { ...found(all.slice(0, 3)), [all[20]]: [today, "a:vila-1"] },
      },
    });
    at(`/livro/animals?w=${all[20]}`);
    expect(
      screen.getByRole("heading", { name: "Página 2 de 3" }),
    ).toBeVisible();
    const sticker = screen.getByRole("button", {
      name: new RegExp(`Figurinha 21: ${all[20]}, .*, nova`),
    });
    expect(sticker).toHaveClass("is-new");
    expect(sticker).toHaveClass("is-focus");
    // Vista na página: na próxima visita não é mais nova.
    expect(newStickers(usePlayer.getState().player.book, "pt")).toEqual([]);
  });

  it("índice: páginas de cada coleção e figurinhas novas com link para a página", () => {
    const today = bookDay(localToday());
    withBook({
      words: {
        pt: { ...found(all.slice(0, 12)), [all[13]]: [today, "a:vila-1"] },
      },
    });
    at("/livro");
    expect(
      screen.getByRole("img", { name: "1 página completa" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: `Ver ${all[13]} no álbum · Animais · pág. 2`,
      }),
    ).toHaveAttribute("href", `/livro/animals?w=${all[13]}`);
  });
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
    expect(
      screen.getByRole("link", {
        name: "Ver RATO no álbum · Animais · pág. 1",
      }),
    ).toHaveAttribute("href", "/livro/animals?w=RATO");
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
