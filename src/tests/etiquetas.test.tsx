import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MoveSummaryChips } from "../features/puzzle/MoveSummaryChips";
import type { MoveSummary } from "../features/puzzle/messages";
import { setLang, type Lang } from "../i18n";
import { MT } from "../i18n/match";

afterEach(() => {
  cleanup();
  setLang("pt");
});

const show = (summary: MoveSummary) => {
  render(
    <p>
      <MoveSummaryChips summary={summary} />
    </p>,
  );
  return [...document.querySelectorAll(".msg-chip")].map(
    (el) => `${el.classList[1]}: ${el.textContent}`,
  );
};
const mixed = { won: 2, penalty: 1, returned: 1 };

describe("Etiquetas do resumo da jogada no painel da pista", () => {
  it.each<[Lang, string[], string]>([
    [
      "pt",
      ["good: +2 pontos", "bad: 1 letra errada · −1"],
      "+2 pontos · −1 ponto · 1 letra voltou ao banco · Nem toda letra serve: use só as que encaixam",
    ],
    [
      "en",
      ["good: +2 points", "bad: 1 wrong letter · −1"],
      "+2 points · −1 point · 1 letter went back to your rack · Not every letter fits: use only the ones that do",
    ],
    [
      "es",
      ["good: +2 puntos", "bad: 1 letra incorrecta · −1"],
      "+2 puntos · −1 punto · 1 letra volvió a tu atril · No todas las letras sirven: usa solo las que encajan",
    ],
  ])("jogada mista com o lembrete, em %s", (lang, chips, sentence) => {
    setLang(lang);
    expect(show({ move: mixed, note: MT.onlyFitting })).toEqual(chips);
    // O lembrete não se perde: fica na linha de baixo das etiquetas.
    expect(document.querySelector(".msg-note")).toHaveTextContent(
      MT.onlyFitting,
    );
    // Só a frase completa é lida pelo leitor de tela.
    expect(screen.getByText(sentence)).toHaveClass("sr-only");
    expect(document.querySelector(".msg-chips")).toHaveAttribute("aria-hidden");
    expect(document.querySelector(".msg-note")).toHaveAttribute("aria-hidden");
  });

  it("tempo esgotado com duas etiquetas mostra o texto do relógio", () => {
    expect(
      show({ move: { won: 0, penalty: 2, returned: 2 }, timeUp: true }),
    ).toEqual(["info: Tempo esgotado", "bad: 2 letras erradas · −2"]);
    expect(document.querySelector(".msg-note")).toBeNull();
  });

  it("com três etiquetas, a do relógio fica só com o ícone (cabe numa linha no celular)", () => {
    setLang("es");
    expect(show({ move: mixed, timeUp: true })).toEqual([
      "info: ",
      "good: +2 puntos",
      "bad: 1 letra incorrecta · −1",
    ]);
    expect(document.querySelector(".msg-chip.info svg")).not.toBeNull();
    expect(
      screen.getByText(/^Se acabó el tiempo\. \+2 puntos · −1 punto/),
    ).toHaveClass("sr-only");
  });
});
