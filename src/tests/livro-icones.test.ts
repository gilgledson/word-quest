import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import icons from "../data/livro/icones.json";
import pt from "../data/livro/pt.json";
import es from "../data/livro/es.json";
import en from "../data/livro/en.json";
import { stickerIcon } from "../features/book/stickerIcons";

const CATALOGS: Record<string, { words: Record<string, unknown> }> = {
  pt,
  es,
  en,
};
const ICONS = icons as Record<string, Record<string, string>>;

describe("ícones das figurinhas (OpenMoji)", () => {
  it("só palavras do catálogo do idioma e com o SVG no projeto", () => {
    for (const [lang, map] of Object.entries(ICONS)) {
      expect(CATALOGS[lang], lang).toBeDefined();
      for (const [word, hex] of Object.entries(map)) {
        expect(CATALOGS[lang].words[word], `${lang} ${word}`).toBeDefined();
        expect(
          existsSync(`public/art/livro/emoji/${hex}.svg`),
          `${lang} ${word} ${hex}`,
        ).toBe(true);
      }
    }
  });

  it("caminho do ícone por idioma e nada para quem não tem", () => {
    const [word, hex] = Object.entries(ICONS.pt)[0] ?? [];
    if (word)
      expect(stickerIcon("pt", word)).toBe(`/art/livro/emoji/${hex}.svg`);
    expect(stickerIcon("pt", "PALAVRA-QUE-NAO-EXISTE")).toBeNull();
    expect(stickerIcon("xx", "SOL")).toBeNull();
  });
});
