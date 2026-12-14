import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BookMatchButton,
  flyBookWords,
} from "../features/book/BookMatchButton";
import { useBookSession } from "../features/book/bookSession";
import { emptyBook, type BookCatalog } from "../game/book";
import { setBookCatalog } from "../game/bookCatalog";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";
import { setLang } from "../i18n";

const cat: BookCatalog = {
  v: 1,
  lang: "pt",
  collections: ["animals", "food"],
  worlds: ["vila"],
  words: {
    GATO: [0, 0, "Mia no telhado"],
    PAO: [1, 3, "Sai do forno"],
  },
};

const show = (animated: boolean) =>
  render(
    <MemoryRouter>
      <BookMatchButton sessionKey="vs:vila-1" animated={animated} />
    </MemoryRouter>,
  );

beforeEach(() => {
  setLang("pt");
  setBookCatalog("pt", cat);
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      book: {
        ...emptyBook(),
        words: { pt: { GATO: [347, "a:vila-1"], PAO: [347, "a:vila-1"] } },
      },
    },
    ready: true,
  });
});
afterEach(() => {
  cleanup();
  useBookSession.setState({ key: undefined, words: [] });
});

describe("Botão do Grande Livro na partida", () => {
  it("conta as palavras novas desta partida e abre a folha com elas", () => {
    useBookSession.setState({ key: "vs:vila-1", words: ["GATO", "PAO"] });
    show(false);
    const button = screen.getByRole("button", {
      name: "Grande Livro: 2 palavras novas nesta partida",
    });
    expect(button).toHaveTextContent("2");
    fireEvent.click(button);
    expect(screen.getByText("Descobertas desta partida")).toBeInTheDocument();
    expect(screen.getByText("GATO")).toBeInTheDocument();
    expect(screen.getByText("PAO")).toBeInTheDocument();
    expect(screen.getByText("Épica")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Abrir o Grande Livro" }),
    ).toHaveAttribute("href", "/livro");
  });

  it("ignora as palavras de outra partida e mostra o convite sem descobertas", () => {
    useBookSession.setState({ key: "outra", words: ["GATO"] });
    show(false);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Grande Livro: 0 palavras novas nesta partida",
      }),
    );
    expect(
      screen.getByText("Feche palavras inéditas para escrevê-las no livro."),
    ).toBeInTheDocument();
  });

  it("com as animações desligadas, nada voa e a contagem sobe na hora", () => {
    show(false);
    act(() => {
      useBookSession.setState({ key: "vs:vila-1", words: ["GATO"] });
      flyBookWords([{ word: "GATO", rarity: 0, x: 10, y: 10 }]);
    });
    expect(document.querySelector(".book-flight")).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "Grande Livro: 1 palavra nova nesta partida",
      }),
    ).toHaveTextContent("1");
  });
});
