import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ResultSheet } from "../features/puzzle/ResultSheet";

const css = (name: string) =>
  readFileSync(join(process.cwd(), "src/app/styles", name), "utf8");

/**
 * "Próxima fase" na primeira vitória. As regras do cartão com a seção do Grande Livro usavam
 * `:has(> .book-result.first)`; quando o cartão ganhou os grupos `.result-sheet-main` e
 * `.result-sheet-side` (duas colunas na tela deitada), a seção deixou de ser filha direta e todas
 * pararam de valer, a dos botões presos ao fim inclusive: no quadro da Playgama (846×421) o botão
 * ficava abaixo da dobra. O jsdom não calcula layout, então o teste guarda os seletores.
 */
describe("botões do cartão de resultado sempre à vista", () => {
  it("a seção do livro é procurada em qualquer nível do corpo do cartão", () => {
    const book = css("book-entry.css");
    expect(book).not.toMatch(/:has\(\s*>\s*\.book-result/);
    expect(book).toMatch(
      /\.result-sheet-body:has\(\.book-result\.first\) \.result-sheet-actions \{[^}]*position: sticky/,
    );
  });

  it("no palco deitado os botões ficam presos ao fim da coluna", () => {
    expect(css("result-sheet.css")).toMatch(
      /\.app-compact-play \.result-sheet-actions \{[^}]*position: sticky/,
    );
    expect(css("side-panel.css")).toMatch(
      /\.app-playing \.result-sheet-actions \{[^}]*position: sticky/,
    );
  });

  it("o cartão continua com os grupos que essas regras supõem", () => {
    const src = readFileSync(
      join(process.cwd(), "src/features/puzzle/ResultSheet.tsx"),
      "utf8",
    );
    expect(ResultSheet).toBeTypeOf("function");
    expect(src).toContain('className="result-sheet-side"');
    expect(src).toContain('className="result-sheet-actions"');
  });
});
