/**
 * SDK da GamePix (build `npm run build:gamepix`; docs: partners.gamepix.com/sdk/doc/javascript).
 *
 * - O script do SDK é o primeiro do <head> (plugin do Vite), com `GamePixConfig.lifecycle = 'manual'`:
 *   o jogo avisa o carregamento (`loading`), quando pode aparecer (`loaded`) e o início real do jogo
 *   (`gameStart`, na primeira partida). Aqui só se usa o `window.GamePix` que ele cria.
 * - Pausa e retomada (anúncio, menus do portal): o jogo congela e fica MUDO (regra obrigatória).
 * - Idioma: o do portal (pt, es; o resto vira inglês), como na Playgama.
 * - Anúncio: só em pausa natural, ao entrar numa partida a partir da segunda da sessão; nunca por
 *   tempo nem durante a partida. O SDK pausa e retoma sozinho em volta do anúncio.
 * - Progresso: localStorage (src/services/gamepixStore.ts), que o SDK sincroniza.
 * Fora do build da GamePix nada disso roda; falha do SDK: o jogo segue sem ele.
 */
import { isGamePix } from "./platform";
import { holdMusic } from "./music";
import { holdSfx } from "./sound";
import { setGamePaused } from "./gamePause";
import { LANG_KEY, setLang } from "../i18n";
import { platformLanguage } from "./playgama";

interface GamePixSdk {
  lang?(): string;
  lifecycle?: {
    loading(percentage: number): unknown;
    loaded(): Promise<unknown>;
    gameStart(): unknown;
  };
  events?: { on(name: string, cb: () => void): unknown };
  ads?: { interstitial(): Promise<unknown> };
  soundOff?: () => void;
  soundOn?: () => void;
}

const sdk = () => (globalThis as unknown as { GamePix?: GamePixSdk }).GamePix;

let paused = false;
let muted = false;
let silent = false;
/** Som parado enquanto o portal pausa ou pede silêncio (soundOff); volta quando os dois soltam. */
function syncAudio() {
  const on = paused || muted;
  if (silent === on) return;
  silent = on;
  holdMusic(on);
  holdSfx(on);
}
function setPaused(on: boolean) {
  if (paused === on) return;
  paused = on;
  syncAudio();
  // A partida congela (vez do rival e toques) até o portal soltar.
  setGamePaused(on);
}
function setMuted(on: boolean) {
  if (muted === on) return;
  muted = on;
  syncAudio();
}

const PLATFORM_LANG_KEY = "wordquest.gamepixLang";

/** Liga o SDK antes do primeiro desenho: pausa/som, idioma e o início do carregamento. */
export function initGamePix() {
  if (!isGamePix()) return;
  const g = sdk();
  if (!g) return;
  try {
    g.events?.on("pause", () => setPaused(true));
    g.events?.on("resume", () => setPaused(false));
    // Som à parte (opcional no SDK, mas o player avisa quando falta): mudo e de volta ao normal.
    g.soundOff = () => setMuted(true);
    g.soundOn = () => setMuted(false);
    g.lifecycle?.loading(30);
  } catch {
    /* SDK com defeito: segue sem ele */
  }
  // Idioma do portal enquanto ele não mudar; a escolha feita dentro do jogo vale até lá.
  try {
    const mapped = platformLanguage(g.lang?.());
    if (
      localStorage.getItem(PLATFORM_LANG_KEY) !== mapped ||
      !localStorage.getItem(LANG_KEY)
    ) {
      setLang(mapped);
      localStorage.setItem(PLATFORM_LANG_KEY, mapped);
    }
  } catch {
    /* sem localStorage: fica o idioma do navegador */
  }
}

let loaded: Promise<unknown> | undefined;
/** A primeira tela jogável apareceu: o portal tira a barra dele e mostra o jogo. */
export function gamepixGameReady() {
  const g = sdk();
  if (!isGamePix() || !g?.lifecycle || loaded) return;
  try {
    g.lifecycle.loading(100);
    loaded = Promise.resolve(g.lifecycle.loaded()).catch(() => {});
  } catch {
    loaded = Promise.resolve();
  }
}

let matches = 0;
let adBusy = false;
/**
 * Entrou numa partida: a primeira marca o início do jogo (`gameStart`); a partir da segunda da
 * sessão pede um anúncio (o portal decide se mostra), um por vez.
 */
export function gamepixMatchStart() {
  const g = sdk();
  if (!isGamePix() || !g) return;
  matches += 1;
  try {
    g.lifecycle?.gameStart();
  } catch {
    /* segue */
  }
  if (matches < 2 || adBusy || !g.ads || !loaded) return;
  adBusy = true;
  void loaded
    .then(() => g.ads!.interstitial())
    .catch(() => {})
    .finally(() => {
      adBusy = false;
    });
}

/** Testes: volta ao começo. */
export function resetGamePixForTests() {
  paused = false;
  muted = false;
  silent = false;
  loaded = undefined;
  matches = 0;
  adBusy = false;
  setGamePaused(false);
}
