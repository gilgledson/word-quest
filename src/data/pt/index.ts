import levels from "../levels.json";
import casual from "../casual.json";
import variants from "../level-variants.json";
import worlds from "../worlds.json";
import type { Catalog, CasualTheme, World } from "../catalog";
import type { Puzzle, PuzzleWord } from "../../game/crossword-engine";

/**
 * Catálogo do português como módulo à parte, igual ao de src/data/es e src/data/en. Só é usado nos
 * builds com `VITE_LAZY_PT=1` (Playgama): lá o pacote principal vem sem as fases em português
 * (vite.config.ts) e só quem joga em português baixa este pedaço.
 */
export const catalog: Catalog = {
  worlds: worlds as World[],
  levels: levels as Puzzle[],
  variants: variants as Record<string, PuzzleWord[][]>,
  casual: (casual as { themes: CasualTheme[] }).themes,
};
