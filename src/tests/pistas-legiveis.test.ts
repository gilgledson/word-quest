import { describe, expect, it } from "vitest";
import {
  clueFontSize,
  fitClue,
  glueShortWords,
} from "../features/puzzle/clueFit";

// Sem canvas no jsdom, a medida é ~0,6 da altura da letra por caractere.
describe("tamanho da letra das pistas", () => {
  it("pista curta usa o tamanho cheio", () => {
    expect(clueFontSize("Resto", 51, 52, 12.5)).toBe(12.5);
  });
  it("palavra longa encolhe até caber inteira na largura", () => {
    const fs = clueFontSize("Empacotar", 51, 52, 12.5);
    expect(fs).toBeLessThan(12.5);
    expect(9 * 0.6 * fs).toBeLessThanOrEqual(51);
  });
  it("na metade da casa dupla, as linhas cabem na altura", () => {
    const fs = clueFontSize("Nota após o mi", 51, 25, 11.4, 6.5, 1);
    // "Nota após" + "o mi" em 2 linhas de fs px.
    expect(2 * fs).toBeLessThanOrEqual(25);
  });
  it("sem tamanho que caiba, fica no mínimo", () => {
    expect(clueFontSize("Anticonstitucionalissimamente", 40, 40, 12)).toBe(7);
  });
});

describe("pistas sem palavrinha sozinha na linha", () => {
  const nb = "\u00a0";
  it("a palavrinha final vai com a anterior", () => {
    expect(glueShortWords("Abaixo de")).toBe(`Abaixo${nb}de`);
    expect(glueShortWords("Plural de o")).toBe(`Plural de${nb}o`);
  });
  it("a palavrinha do meio vai com a seguinte", () => {
    expect(glueShortWords("Antes do dois")).toBe(`Antes do${nb}dois`);
  });
  it("pista sem palavrinha fica igual", () => {
    expect(glueShortWords("Paisagem")).toBe("Paisagem");
    expect(glueShortWords("Escolher na urna")).toBe(`Escolher na${nb}urna`);
  });
  it("na metade da casa dupla usa a versão colada quando cabe", () => {
    const fit = fitClue("Plural de o", 66, 33, 12.5, 6.5, 1);
    expect(fit.text).toBe(`Plural de${nb}o`);
  });
  it("se colar obriga a encolher demais, fica a pista como veio", () => {
    const fit = fitClue("Anticonstitucional de", 60, 40, 12, 7);
    expect(fit.text).toBe("Anticonstitucional de");
    expect(fit.size).toBe(clueFontSize("Anticonstitucional de", 60, 40, 12, 7));
  });
});
