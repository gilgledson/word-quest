/**
 * Playgama Bridge (build `npm run build:playgama`; docs: wiki.playgama.com/playgama/bridge-sdk).
 *
 * - O script `playgama-bridge.js` vai dentro do pacote e é o primeiro do <head> (plugin do Vite em
 *   modo `local`): nada carregado de fora. Aqui só se usa o `window.bridge` que ele cria.
 * - `initPlaygama()` roda ANTES do primeiro desenho: inicializa o SDK, escolhe o idioma da
 *   plataforma (se o jogador ainda não escolheu um) e liga pausa/som.
 * - Progresso: a Playgama exige salvar pelo `bridge.storage` (nada de IndexedDB/localStorage), por
 *   isso o repositório do jogador passa por `playgamaStore` neste build.
 * - `game_ready` sai quando a primeira tela jogável aparece; anúncio só em pausa natural (ao entrar
 *   numa partida, depois da primeira); o SDK decide a frequência.
 * Fora do build da Playgama nada disso roda.
 */
import { isPlaygama } from "./platform";
import { holdMusic } from "./music";
import { holdSfx } from "./sound";
import { setPlaygamaStoreReady } from "./playgamaStore";
import { resyncGamePause, setGamePaused, setPauseResync } from "./gamePause";
import { LANG_KEY, setLang } from "../i18n";
import { notePlatformLang } from "./loadBurst";

interface Bridge {
  initialize(): Promise<void>;
  setGameLoadingProgress?(percent: number): void;
  gameVersion?: string | null;
  EVENT_NAME: Record<string, string>;
  platform: {
    language?: string;
    isAudioEnabled?: boolean;
    isPaused?: boolean;
    sendMessage(message: string): unknown;
    on(event: string, cb: (value: boolean) => void): void;
  };
  advertisement: {
    isInterstitialSupported?: boolean;
    interstitialState?: string;
    rewardedState?: string;
    showInterstitial(placement?: string): unknown;
    on(event: string, cb: (state: string) => void): void;
  };
}

const bridge = () => (globalThis as unknown as { bridge?: Bridge }).bridge;

let ready = false;
const holds = { audioOff: false, paused: false, ad: false };
function hold(key: keyof typeof holds, on: boolean) {
  holds[key] = on;
  const any = holds.audioOff || holds.paused || holds.ad;
  holdMusic(any);
  holdSfx(any);
  // Pausa da plataforma ou anúncio na tela: a partida congela (vez do rival e toques) até soltar.
  setGamePaused(holds.paused || holds.ad);
}

const PLATFORM_LANG_KEY = "wordquest.playgamaLang";

/** Idioma do jogo para o `platform.language` do Bridge (pt_br, es, en…); o resto vira inglês. */
export function platformLanguage(l: string | undefined): "pt" | "es" | "en" {
  const v = (l ?? "").toLowerCase();
  return v.startsWith("pt") ? "pt" : v.startsWith("es") ? "es" : "en";
}

/** Inicializa o SDK antes do primeiro desenho. Falha do SDK: o jogo segue sem ele. */
export async function initPlaygama() {
  if (!isPlaygama()) return;
  const b = bridge();
  if (!b) return;
  try {
    // Versão do pacote nos eventos e nos erros, para comparar um arquivo com o outro no painel deles.
    b.gameVersion = __BUNDLE_VERSION__;
    await b.initialize();
    ready = true;
    setPlaygamaStoreReady(true);
  } catch {
    return;
  }
  b.setGameLoadingProgress?.(50);
  // Idioma: só o da plataforma (regra 3.4.2 da Playgama), inglês quando ela não manda um que o jogo
  // tem. A escolha feita dentro do jogo vale enquanto a plataforma não trocar de idioma; se trocar,
  // o jogo segue a plataforma (o último idioma visto fica em `PLATFORM_LANG_KEY`).
  notePlatformLang(b.platform.language);
  try {
    const mapped = platformLanguage(b.platform.language);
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
  // Som desligado pela plataforma desde o início, e os avisos de som/pausa (abas, anúncios).
  hold("audioOff", b.platform.isAudioEnabled === false);
  const E = b.EVENT_NAME;
  b.platform.on(E.AUDIO_STATE_CHANGED, (on) => hold("audioOff", !on));
  b.platform.on(E.PAUSE_STATE_CHANGED, (paused) => hold("paused", paused));
  b.advertisement.on(E.INTERSTITIAL_STATE_CHANGED, (state) =>
    hold("ad", state === "opened"),
  );
  if (b.advertisement.interstitialState === "opened") hold("ad", true);
  // Volta do anúncio sem o aviso de "despausar": a película prendia o jogo. Ao tocar nela ou o jogo
  // voltar ao foco, confere o estado atual do Bridge e solta se nada mais estiver na tela.
  setPauseResync((byTouch) => resyncPlaygamaPause(b, byTouch));
  const later = () => window.setTimeout(resyncGamePause, 300);
  window.addEventListener("focus", later);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") later();
  });
}

/**
 * A pausa ainda vale? Toque na película (`byTouch`): não — o toque chegou ao jogo, então nada está
 * por cima, mesmo que o Bridge ainda diga "anúncio aberto" (às vezes o fim não é avisado). Sem
 * toque: só solta com a página visível e sem anúncio aberto segundo o Bridge.
 */
function resyncPlaygamaPause(b: Bridge, byTouch: boolean) {
  if (typeof document !== "undefined" && document.visibilityState === "hidden")
    return;
  if (byTouch) {
    hold("ad", false);
    hold("paused", false);
    return;
  }
  const adOpen =
    b.advertisement.interstitialState === "opened" ||
    b.advertisement.rewardedState === "opened" ||
    b.advertisement.rewardedState === "rewarded";
  if (adOpen) return;
  hold("ad", false);
  // O Bridge junta as pausas (aba, anúncio, portal); sem anúncio aberto, a dele também não prende.
  hold("paused", false);
}

let announced = false;
/** A primeira tela jogável apareceu (não durante o carregamento). */
export function playgamaGameReady() {
  const b = bridge();
  if (!isPlaygama() || !ready || !b || announced) return;
  announced = true;
  b.setGameLoadingProgress?.(100);
  void Promise.resolve(b.platform.sendMessage("game_ready")).catch(() => {});
}

let matches = 0;
/** Entrou numa partida: a partir da segunda da sessão pede um anúncio (o SDK decide se mostra). */
export function playgamaMatchStart() {
  const b = bridge();
  if (!isPlaygama() || !ready || !b) return;
  matches += 1;
  if (matches < 2 || b.advertisement.isInterstitialSupported === false) return;
  try {
    void Promise.resolve(b.advertisement.showInterstitial("match_start")).catch(
      () => {},
    );
  } catch {
    /* sem anúncio: segue o jogo */
  }
}

/** Testes: volta ao começo. */
export function resetPlaygamaForTests() {
  ready = false;
  setPlaygamaStoreReady(false);
  announced = false;
  matches = 0;
  holds.audioOff = holds.paused = holds.ad = false;
  setGamePaused(false);
  setPauseResync(undefined);
}
