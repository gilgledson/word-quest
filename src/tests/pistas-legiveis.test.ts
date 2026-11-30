import { describe, expect, it } from "vitest";
import { clueFontSize } from "../features/puzzle/clueFit";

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
