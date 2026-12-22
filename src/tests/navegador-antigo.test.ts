import { describe, expect, it, vi } from "vitest";
import { normalize } from "../game/engine/grid";
import { bookKey } from "../game/book";
import { normalizeWord } from "../game/builder/dictionary";
import { backupLocal } from "../services/backups";
import { backupStore, initialPlayer } from "../services/repository";
import postcss from "postcss";
import { stageQuery } from "../hooks/useWideWeb";
import webStage, {
  convertUnits,
  flatSelector,
  transformFallback,
} from "../../scripts/postcss-web-stage.mjs";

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

  it("sem @container o palco da tela deitada não liga", () => {
    try {
      vi.stubGlobal("CSS", { supports: () => false });
      expect(stageQuery()).toBe("not all");
      vi.stubGlobal("CSS", { supports: () => true });
      expect(stageQuery()).toContain("landscape");
    } finally {
      vi.unstubAllGlobals();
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

  it("translate, rotate e scale soltos ganham um transform equivalente", () => {
    const of = (css: Record<string, string>) =>
      transformFallback(
        Object.entries(css).map(([prop, value]) => ({ prop, value })),
      );
    expect(of({ translate: "-50% 0" })).toBe("translate(-50%, 0)");
    expect(of({ translate: "0 calc(-1 * (1px + 2px) * 3)" })).toBe(
      "translate(0, calc(-1 * (1px + 2px) * 3))",
    );
    expect(of({ transform: "skewX(1deg)", rotate: "45deg" })).toBe(
      "rotate(45deg) skewX(1deg)",
    );
    expect(of({ translate: "none" })).toBe("none");
    expect(of({ color: "red" })).toBeNull();
  });

  it("@layer ganha uma cópia que perde do nosso CSS", async () => {
    expect(flatSelector(".a:hover::before")).toBe(":where(.a:hover)::before");
    expect(flatSelector(":before")).toBe(":before");
    const { css } = await postcss([webStage()]).process(
      "@layer utilities{.fixed{position:fixed}}",
      { from: undefined },
    );
    expect(css).toContain("@layer utilities{.fixed{position:fixed}}");
    expect(css.replace(/\s+/g, "")).toContain(
      "@supportsnotselector(:has(a)){:where(.fixed){position:fixed}}",
    );
  });

  it("nenhum componente comum usa translate, rotate ou scale soltos no style", () => {
    // Nos componentes do motion o próprio motion escreve `transform`.
    const bad = game.flatMap(([f, s]) =>
      [...s.matchAll(/<([\w.]+)[^<>]*?style=\{\{([^}]|\}(?!\}))*\}\}/g)]
        .filter(
          ([tag, name]) =>
            !name.startsWith("motion.") &&
            /\b(translate|rotate|scale):/.test(
              tag.slice(tag.indexOf("style=")),
            ),
        )
        .map(([, name]) => `${f} <${name}>`),
    );
    expect(bad).toEqual([]);
  });
});
