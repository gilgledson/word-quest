/**
 * Feature flags. O Construtor de Palavras começa DESLIGADO: só aparece quando o conteúdo publicado
 * diz `flags.builder: true` (liga e desliga sem publicar app novo) ou, num aparelho de teste, com
 * `localStorage["wordquest.builder"] = "1"` (e "0" força desligado).
 */
import { contentFlags } from "../content/content";

/** Valor de fábrica do Construtor de Palavras (desligado até o dono autorizar). */
export const BUILDER_DEFAULT = false;
const KEY = "wordquest.builder";

export function builderEnabled(): boolean {
  try {
    const local = localStorage.getItem(KEY);
    if (local === "1") return true;
    if (local === "0") return false;
  } catch {
    /* sem localStorage: segue para o conteúdo */
  }
  return contentFlags().builder ?? BUILDER_DEFAULT;
}
