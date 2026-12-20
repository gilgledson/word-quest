/**
 * SDK HTML5 da CrazyGames (v3), só no build do portal (`isCrazyGames()`; plano:
 * docs/planos/crazygames.md). Na fase 1 (Basic Launch) usa só o mínimo:
 * - `loadingStart`/`loadingStop` enquanto o jogo prepara o jogador;
 * - `gameplayStart`/`gameplayStop` ao entrar e sair de uma partida. Eles medem o download inicial até
 *   o primeiro `gameplayStart` e o tempo de jogo.
 * Anúncios, conta e progresso do SDK ficam para a fase 2. Qualquer falha do SDK (bloqueado, fora do
 * portal) é ignorada: o jogo segue igual.
 */
import { isCrazyGames } from "./platform";

export const CRAZYGAMES_SDK_URL =
  "https://sdk.crazygames.com/crazygames-sdk-v3.js";

interface CrazySdk {
  init(): Promise<void>;
  game: {
    gameplayStart(): void;
    gameplayStop(): void;
    loadingStart(): void;
    loadingStop(): void;
  };
}
declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySdk };
  }
}

let sdk: Promise<CrazySdk | undefined> | undefined;

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("crazygames sdk"));
    document.head.appendChild(s);
  });
}

/** O SDK pronto (carrega e inicia uma vez). Fora do portal, `undefined`. */
export function crazySdk(): Promise<CrazySdk | undefined> {
  if (!isCrazyGames() || typeof document === "undefined")
    return Promise.resolve(undefined);
  sdk ??= (async () => {
    try {
      if (!window.CrazyGames) await loadScript(CRAZYGAMES_SDK_URL);
      const s = window.CrazyGames?.SDK;
      if (!s) return undefined;
      await s.init();
      return s;
    } catch {
      return undefined;
    }
  })();
  return sdk;
}

function call(fn: (s: CrazySdk) => void) {
  void crazySdk().then((s) => {
    if (!s) return;
    try {
      fn(s);
    } catch {
      /* O SDK é opcional: o jogo segue. */
    }
  });
}

let loading = false;
/** O jogo começou a preparar (antes do jogador carregar). */
export function crazyLoadingStart() {
  if (loading) return;
  loading = true;
  call((s) => s.game.loadingStart());
}
/** O jogo terminou de preparar. */
export function crazyLoadingStop() {
  if (!loading) return;
  loading = false;
  call((s) => s.game.loadingStop());
}

let playing = false;
/**
 * Avisa o SDK se o jogador está numa partida (`partida_*` em `screenOf`). Só manda quando muda:
 * entrar numa partida = `gameplayStart`; sair para qualquer tela = `gameplayStop`.
 */
export function crazyGameplay(inMatch: boolean) {
  if (inMatch === playing) return;
  playing = inMatch;
  call((s) => (inMatch ? s.game.gameplayStart() : s.game.gameplayStop()));
}

/** Testes: volta ao começo. */
export function resetCrazyGamesForTests() {
  sdk = undefined;
  loading = false;
  playing = false;
}
