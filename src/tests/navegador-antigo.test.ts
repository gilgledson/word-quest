import { describe, expect, it } from "vitest";
import { normalize } from "../game/engine/grid";
import { bookKey } from "../game/book";
import { normalizeWord } from "../game/builder/dictionary";
import { convertUnits } from "../../scripts/postcss-web-stage.mjs";

const sources = import.meta.glob("../**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("navegador antigo", () => {
  it("nenhum arquivo do jogo usa lookbehind (Safari até 16.3 não abre)", () => {
    const bad = Object.entries(sources)
      .filter(([f]) => !f.startsWith("./") && !f.includes("/tests/"))
      .filter(([, s]) => /\(\?<[=!]/.test(s))
      .map(([f]) => f);
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  it("tira os acentos e mantém o Ñ igual à regra antiga", () => {
    // Montada em texto para não ser confundida com uso no jogo.
    const old = new RegExp(
      "(?<![nN])\\u0303|[\\u0300-\\u0302\\u0304-\\u036f]",
      "g",
    );
    const before = (t: string) =>
      t.normalize("NFD").replace(old, "").normalize("NFC").toUpperCase();
    const marks = ["", "\u0301", "\u0303", "\u0308", "\u0327"];
    for (const l of ["n", "N", "a", "o", "c", "u"])
      for (const a of marks)
        for (const b of marks)
          for (const c of marks) {
            const text = `x${l}${a}${b}${c}z`;
            expect(normalize(text), JSON.stringify(text)).toBe(before(text));
          }
    for (const f of [normalize, bookKey, normalizeWord]) {
      expect(f("coração")).toBe("CORACAO");
      expect(f("mañana")).toBe("MAÑANA");
      expect(f("pingüino")).toBe("PINGUINO");
    }
  });

  it("dvh cai para vh onde o navegador não conhece a unidade", () => {
    expect(convertUnits("clamp(8px, 2dvh, 22px)")).toBe(
      "clamp(8px, calc(2 * var(--stage-vh, var(--dvh, 1vh))), 22px)",
    );
  });
});
