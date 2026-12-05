import { describe, expect, it } from "vitest";
import { activeLayer, type LayerState } from "../features/puzzle/overlayGate";

const base: LayerState = {
  modalOpen: false,
  complete: false,
  coach: false,
  tip: false,
  tipHeld: false,
  joker: false,
  strip: false,
};

describe("uma orientação por vez na partida", () => {
  it("janela aberta vence tudo: nenhum balão cobre a troca de letras", () => {
    expect(
      activeLayer({ ...base, modalOpen: true, tip: true, strip: true }),
    ).toBe("modal");
  });
  it("tutorial guiado vem antes das dicas", () => {
    expect(activeLayer({ ...base, coach: true, tip: true, strip: true })).toBe(
      "coach",
    );
  });
  it("dica pendente esconde a faixa de passos", () => {
    expect(activeLayer({ ...base, tip: true, strip: true })).toBe("tip");
  });
  it("dica segurada na vez do rival não libera a faixa", () => {
    expect(
      activeLayer({ ...base, tip: true, tipHeld: true, strip: true }),
    ).toBe("none");
  });
  it("sem dica, curinga e depois a faixa", () => {
    expect(activeLayer({ ...base, joker: true, strip: true })).toBe("joker");
    expect(activeLayer({ ...base, strip: true })).toBe("strip");
  });
  it("partida acabada não mostra orientação", () => {
    expect(activeLayer({ ...base, complete: true, tip: true })).toBe("none");
  });
});
