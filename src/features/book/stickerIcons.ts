/**
 * Ícone da figurinha (OpenMoji, CC BY-SA 4.0 — https://openmoji.org): só as palavras em que o desenho
 * mostra claramente a palavra no sentido da pista (lista revisada por idioma em
 * data/livro/icones.json, gerada por scripts/livro-icones.mjs). As outras seguem tipográficas.
 * Os SVGs ficam em public/art/livro/emoji/<código>.svg e não entram no pré-carregamento do site.
 */
import icons from "../../data/livro/icones.json";
import type { Lang } from "../../i18n";

const ICONS = icons as Record<string, Record<string, string>>;

/** Caminho do SVG do ícone da palavra, ou null quando a figurinha não tem ícone. */
export function stickerIcon(lang: Lang | string, word: string): string | null {
  const hex = ICONS[lang]?.[word];
  return hex ? `/art/livro/emoji/${hex}.svg` : null;
}
