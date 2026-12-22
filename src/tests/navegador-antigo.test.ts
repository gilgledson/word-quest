import { describe, expect, it, vi } from "vitest";
import { normalize } from "../game/engine/grid";
import { bookKey } from "../game/book";
import { normalizeWord } from "../game/builder/dictionary";
import { backupLocal } from "../services/backups";
import { backupStore, initialPlayer } from "../services/repository";
import { convertUnits } from "../../scripts/postcss-web-stage.mjs";

const sources = import.meta.glob("../**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("navegador antigo", () => {
  /**
   * Complemento do eslint-plugin-compat (.oxlintrc.json, `npm run lint`), que não sabe o tipo das
   * variáveis: ele acusa `[1].toSorted()`, mas não `lista.toSorted()`.
   */
  const FORBIDDEN: Record<string, RegExp> = {
    "lookbehind (Safari até 16.3 não abre)": /\(\?<[=!]/,
    "findLast/findLastIndex": /\.findLast(Index)?\(/,
    "toSorted/toReversed/toSpliced": /\.to(Sorted|Reversed|Spliced)\(/,
    "Object.groupBy/Map.groupBy": /\b(Object|Map)\.groupBy\(/,
    "Promise.withResolvers": /\bPromise\.withResolvers\b/,
    "AbortSignal.timeout/any": /\bAbortSignal\.(timeout|any)\(/,
  };
  const game = Object.entries(sources).filter(
    ([f]) => !f.startsWith("./") && !f.includes("/tests/"),
  );
  it.each(Object.entries(FORBIDDEN))("o jogo não usa %s", (_, re) => {
    expect(game.length).toBeGreaterThan(100);
    expect(game.filter(([, s]) => re.test(s)).map(([f]) => f)).toEqual([]);
  });

  it("a cópia de segurança funciona sem structuredClone", async () => {
    vi.stubGlobal("structuredClone", undefined);
    const add = vi.spyOn(backupStore, "add").mockResolvedValue(1);
    vi.spyOn(backupStore, "list").mockResolvedValue([]);
    try {
      await backupLocal("u1", initialPlayer, "teste", 1);
      const saved = add.mock.calls[0][0].data;
      expect(saved).toEqual(JSON.parse(JSON.stringify(initialPlayer)));
      expect(saved).not.toBe(initialPlayer);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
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
