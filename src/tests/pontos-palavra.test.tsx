import { act, render, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang, type Lang } from "../i18n";
import { ScoreFloats } from "../features/puzzle/ScoreFloats";
import {
  useScoreFloats,
  type WordBurst,
} from "../features/puzzle/useScoreFloats";

afterEach(() => vi.useRealTimers());

const card = () => {
  const el = document.createElement("div");
  for (const k of ["0,0", "0,1", "0,2", "0,3", "0,4"]) {
    const c = document.createElement("span");
    c.dataset.cell = k;
    el.append(c);
  }
  return { current: el };
};

describe("Pontos flutuantes ao fechar uma palavra", () => {
  it("uma letra que fecha a palavra mostra o selo com o total da palavra, e a palavra toda brilha em ordem", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useScoreFloats(card(), true));
    // Última letra de uma palavra de 5: 1 da letra + 4 do resto da palavra.
    act(() =>
      result.current.popScore(["0,4"], 1, 4, "p", [
        "0,0",
        "0,1",
        "0,2",
        "0,3",
        "0,4",
      ]),
    );
    // Um selo só, com o total (letra + resto da palavra); nada de "+1" solto.
    expect(result.current.floats).toEqual([]);
    expect(result.current.bursts).toHaveLength(1);
    expect(result.current.bursts[0]).toMatchObject({ points: 5, owner: "p" });
    // A palavra acende na ordem das casas.
    expect(result.current.flash).toEqual(["0,0", "0,1", "0,2", "0,3", "0,4"]);
    act(() => void vi.advanceTimersByTime(2000));
    expect(result.current.bursts).toEqual([]);
    expect(result.current.flash).toEqual([]);
  });
  it("letras soltas, sem fechar palavra, mostram só '+N' das letras", () => {
    const { result } = renderHook(() => useScoreFloats(card(), true));
    act(() => result.current.popScore(["0,1", "0,2"], 2, 0, "ai"));
    expect(result.current.floats).toHaveLength(1);
    expect(result.current.floats[0]).toMatchObject({ text: "+2", kind: "ai" });
    expect(result.current.bursts).toEqual([]);
    expect(result.current.flash).toEqual(["0,1", "0,2"]);
  });
});

describe("Fita 'Palavra completa!' no idioma do jogo", () => {
  afterEach(() => setLang("pt"));
  const ribbon = (l: Lang, owner: WordBurst["owner"]) => {
    setLang(l);
    const burst: WordBurst = { id: 1, points: 5, owner, x: 0, y: 0, scale: 1 };
    const { container, unmount } = render(
      <ScoreFloats floats={[]} bursts={[burst]} />,
    );
    const src = container
      .querySelector(".word-burst-card > img")
      ?.getAttribute("src");
    unmount();
    return src;
  };
  it("pt usa a fita original; es e en usam a fita com o texto traduzido", () => {
    expect(ribbon("pt", "p")).toBe("/art/resultado/fita-jogador.webp");
    expect(ribbon("pt", "ai")).toBe("/art/resultado/fita-rival.webp");
    expect(ribbon("es", "p")).toBe("/art/resultado/fita-jogador-es.webp");
    expect(ribbon("es", "ai")).toBe("/art/resultado/fita-rival-es.webp");
    expect(ribbon("en", "p")).toBe("/art/resultado/fita-jogador-en.webp");
    expect(ribbon("en", "ai")).toBe("/art/resultado/fita-rival-en.webp");
    expect(ribbon("fr", "p")).toBe("/art/resultado/fita-jogador-fr.webp");
    expect(ribbon("fr", "ai")).toBe("/art/resultado/fita-rival-fr.webp");
  });
});
