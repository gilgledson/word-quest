import { expect, it } from "vitest";
import { joinContent, splitContent } from "../content/parts";
import { validateContent } from "../content/validate";
import { BUNDLED_CONTENT } from "../content/content";
import { joinContent as oldJoin } from "./fixtures/content-v1/parts";
import { validateContent as oldValidate } from "./fixtures/content-v1/validate";
import ptBook from "../data/livro/pt.json";
import type { GameContent } from "../content/validate";

const withBook = {
  ...BUNDLED_CONTENT,
  version: 9,
  book: ptBook,
} as unknown as GameContent;

it("apps já instalados montam e aceitam o conteúdo com a parte do livro (e a ignoram)", () => {
  const parts = splitContent(withBook);
  expect(parts.some(([id]) => id === "book")).toBe(true);
  const old = oldJoin(1, 9, parts);
  expect(old).not.toHaveProperty("book");
  expect(oldValidate(old)).toEqual([]);
  // Mesmo recebendo o objeto inteiro (com `book`), a validação antiga não reclama.
  expect(oldValidate(withBook)).toEqual([]);
  expect(old.catalog.levels.length).toBe(BUNDLED_CONTENT.catalog.levels.length);
});

it("app novo monta o livro da parte e valida", () => {
  const back = joinContent(1, 9, splitContent(withBook));
  expect(back.book).toEqual(ptBook);
  expect(validateContent(back)).toEqual([]);
});

it("livro malformado reprova o conteúdo (a publicação para)", () => {
  const bad = {
    ...withBook,
    book: { ...ptBook, words: { casa: [0, 0, "x"] } },
  };
  expect(validateContent(bad)).toContain("livro: casa inválida");
  expect(validateContent({ ...withBook, book: { v: 2 } })).toEqual([
    "livro: formato desconhecido",
  ]);
});

it("conteúdo sem livro continua igual", () => {
  const parts = splitContent(BUNDLED_CONTENT);
  expect(parts.some(([id]) => id === "book")).toBe(false);
  expect(joinContent(1, 0, parts)).not.toHaveProperty("book");
});
