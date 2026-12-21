import { isPortal } from "./platform";
/**
 * Feature flags. O Construtor de Palavras está LIGADO desde 13/12/2026 (lançado para todos). A chave
 * de emergência é o conteúdo publicado: `flags.builder: false` (content/flags.json + publish-content)
 * desliga sem publicar app novo. Num aparelho de teste, `localStorage["wordquest.builder"]` = "1"
 * força ligado e "0" força desligado.
 */
import { contentFlags } from "../content/content";

/** Valor de fábrica do Construtor de Palavras (lançado para todos em 13/12/2026). */
export const BUILDER_DEFAULT = true;
export const BUILDER_FLAG_KEY = "wordquest.builder";
const KEY = BUILDER_FLAG_KEY;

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
 * Grande Livro das Palavras: LIGADO de fábrica desde o lançamento (7.6). Desligado pelo conteúdo,
 * o livro continua registrando em silêncio (nada se perde), mas some da interface e nada é pago;
 * religar mostra tudo de volta, com o que foi alcançado no período "a resgatar". Liga pelo
 * conteúdo (`flags.book: true`) ou, num aparelho de teste, `localStorage["wordquest.book"]` = "1".
 */
export const BOOK_DEFAULT = true;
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

/**
 * Ranking do desafio diário (aprovado pelo dono em 15/12/2026): LIGADO de fábrica, só com servidor
 * configurado. Desliga pelo conteúdo (`flags.dailyRank: false`) ou, num aparelho de teste,
 * `localStorage["wordquest.dailyRank"]` = "0" ("1" força ligado).
 */
export const DAILY_RANK_DEFAULT = true;
const DAILY_RANK_KEY = "wordquest.dailyRank";

export function dailyRankFlag(): boolean {
  try {
    const local = localStorage.getItem(DAILY_RANK_KEY);
    if (local === "1") return true;
    if (local === "0") return false;
  } catch {
    /* sem localStorage: segue para o conteúdo */
  }
  return contentFlags().dailyRank ?? DAILY_RANK_DEFAULT;
}

/**
 * Início direto na primeira fase (aprovado pelo dono em 17/12/2026): quem abre o app pela primeira
 * vez, sem nenhuma partida começada, cai direto na fase 1 (o tutorial), sem a tela inicial. Desde
 * 15/12, 20–25% dos novos viam a tela e saíam sem tocar em "Jogar". LIGADO de fábrica; desliga pelo
 * conteúdo (`flags.autostart: false`) ou, num aparelho de teste, `localStorage["wordquest.autostart"]`
 * = "0" ("1" força ligado).
 */
export const AUTOSTART_DEFAULT = true;
const AUTOSTART_KEY = "wordquest.autostart";

export function autostartEnabled(): boolean {
  try {
    const local = localStorage.getItem(AUTOSTART_KEY);
    if (local === "1") return true;
    if (local === "0") return false;
  } catch {
    /* sem localStorage: segue para o conteúdo */
  }
  return contentFlags().autostart ?? AUTOSTART_DEFAULT;
}

/**
 * Duelo por turnos contra pessoas só com os avisos ligados (18/12/2026): sem eles o jogador não sabe
 * que é a vez dele e a partida morre. Desligável pelo conteúdo (`flags.pushGate: false`).
 */
export function pushGateEnabled(): boolean {
  // Portal (CrazyGames, GameDistribution): os avisos do navegador não funcionam no iframe deles.
  if (isPortal()) return false;
  return contentFlags().pushGate ?? true;
}

type AccountFlag =
  "googleLink" | "googleSignIn" | "cloudSyncProgress" | "authProxy";
/**
 * Conta Google e progresso na nuvem (plano: docs/planos/login-google.md). Tudo DESLIGADO de
 * fábrica; liga pelo conteúdo (`flags.googleLink` etc.) ou, num aparelho de teste,
 * `localStorage["wordquest.googleLink"]` = "1" ("0" força desligado). Desligar nunca encerra uma
 * sessão nem apaga nada: só esconde botões (googleLink/googleSignIn) ou pausa envios (cloudSync).
 */
export function accountFlag(name: AccountFlag): boolean {
  // Portal (CrazyGames, GameDistribution): login externo (Google) é proibido; todos jogam como visitantes.
  if (isPortal()) return false;
  try {
    const local = localStorage.getItem(`wordquest.${name}`);
    if (local === "1") return true;
    if (local === "0") return false;
  } catch {
    /* sem localStorage: segue para o conteúdo */
  }
  return contentFlags()[name] ?? false;
}
