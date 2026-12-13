/**
 * Feature flags. O Construtor de Palavras está LIGADO desde 13/12/2026 (lançado para todos). A chave
 * de emergência é o conteúdo publicado: `flags.builder: false` (content/flags.json + publish-content)
 * desliga sem publicar app novo. Num aparelho de teste, `localStorage["wordquest.builder"]` = "1"
 * força ligado e "0" força desligado.
 */
import { contentFlags } from "../content/content";

/** Valor de fábrica do Construtor de Palavras (lançado para todos em 13/12/2026). */
export const BUILDER_DEFAULT = true;
const KEY = "wordquest.builder";

export function builderEnabled(): boolean {
  try {
    const local = localStorage.getItem(KEY);
    if (local === "1") return true;
    if (local === "0") return false;
  } catch {
    /* sem localStorage: segue para o conteúdo */
  }
  // APK de teste do Construtor (VITE_BUILDER_TEST=1): ligado de fábrica.
  if (import.meta.env.VITE_BUILDER_TEST === "1") return true;
  return contentFlags().builder ?? BUILDER_DEFAULT;
}

/**
 * Grande Livro das Palavras: DESLIGADO de fábrica até o lançamento aprovado pelo dono. Desligado,
 * o livro continua registrando em silêncio (nada se perde), mas some da interface e nada é pago;
 * religar mostra tudo de volta, com o que foi alcançado no período "a resgatar". Liga pelo
 * conteúdo (`flags.book: true`) ou, num aparelho de teste, `localStorage["wordquest.book"]` = "1".
 */
export const BOOK_DEFAULT = false;
const BOOK_KEY = "wordquest.book";

export function bookEnabled(): boolean {
  try {
    const local = localStorage.getItem(BOOK_KEY);
    if (local === "1") return true;
    if (local === "0") return false;
  } catch {
    /* sem localStorage: segue para o conteúdo */
  }
  return contentFlags().book ?? BOOK_DEFAULT;
}
