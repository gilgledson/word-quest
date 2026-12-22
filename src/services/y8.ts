/**
 * SDK da Y8 (build `npm run build:y8`; docs: docs.y8.com/sdk/intro).
 *
 * - O script do SDK (async, CDN da Y8) vai no <head> (plugin do Vite). Ele avisa `y8sdk.ready`; como
 *   pode já ter avisado antes deste código rodar, pede de novo com `emitReadyEvent()` (regra da doc).
 * - Pausa e som (regra obrigatória da Y8): aba escondida ou o jogo perde o foco (clique fora dele) →
 *   a partida congela e fica muda; volta sozinha quando o jogador volta. Durante o anúncio também,
 *   mas só nos callbacks do anúncio (`beforeAd`/`afterAd`): um intervalo pulado não chama nenhum.
 * - Idioma: o do site da Y8 (`getPlatformLocale`: pt, es; outro idioma vira inglês). "en" é também o
 *   "não sei" da Y8 (o www.y8.com principal), então com "en" fica o idioma do navegador.
 * - Anúncio: só em pausa natural, ao entrar numa partida a partir da segunda da sessão
 *   (`type: "next"`); a Y8 controla o intervalo (~180 s). Nunca durante a partida.
 * - Sem login da Y8 por enquanto: o progresso fica no aparelho (IndexedDB), e o jogo é todo
 *   jogável sem conta (regra deles).
 * Fora do build da Y8 nada disso roda; sem o SDK (bloqueador de anúncios) o jogo segue sem ele.
 */
import { isY8 } from "./platform";
import { holdMusic } from "./music";
import { holdSfx } from "./sound";
import { setGamePaused, setPauseResync } from "./gamePause";
import { LANG_KEY, setLang } from "../i18n";
import { platformLanguage } from "./playgama";

interface AdOptions {
  type: "start" | "pause" | "next" | "browse" | "reward";
  name?: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  adBreakDone?: (info: { breakStatus?: string }) => void;
}
interface Y8Sdk {
  init(
    app: { appId: string; autoLogin?: boolean },
    ad?: { gameId: string; onReady?: () => void },
  ): unknown;
  showAd?(opts: AdOptions): Promise<unknown> | unknown;
  getPlatformLocale?(): Promise<string>;
}
interface Y8Global {
  sdk?(): Y8Sdk;
  emitReadyEvent?(): void;
}

const appId = () => import.meta.env.VITE_Y8_APP_ID ?? "";
const gameId = () => import.meta.env.VITE_Y8_GAME_ID ?? "";

let sdk: Y8Sdk | undefined;
const holds = { away: false, ad: false };
let silent = false;
function hold(key: keyof typeof holds, on: boolean) {
  if (holds[key] === on) return;
  holds[key] = on;
  const any = holds.away || holds.ad;
  if (silent !== any) {
    silent = any;
    holdMusic(any);
    holdSfx(any);
  }
  // A partida congela (vez do rival e toques) até o jogador voltar ou o anúncio fechar.
  setGamePaused(any);
}

const PLATFORM_LANG_KEY = "wordquest.y8Lang";
function applyLocale(locale: string | undefined) {
  // "en" é também o "não sei" da Y8 (o www.y8.com principal responde "en" para todo mundo): aí fica
  // o idioma do navegador ou o que o jogador escolheu.
  if (!locale || locale === "en") return;
  try {
    const mapped = platformLanguage(locale);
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

/** Liga a pausa por foco já na abertura e inicia o SDK quando ele carregar. */
export function initY8() {
  if (!isY8()) return;
  // Aba escondida ou clique fora do jogo: pausa e silêncio até voltar (regra da Y8).
  const away = () => hold("away", document.hidden || !document.hasFocus());
  document.addEventListener("visibilitychange", away);
  window.addEventListener("blur", () => hold("away", true));
  window.addEventListener("focus", () => hold("away", document.hidden));
  // Tocar na película: o toque chegou ao jogo, então ele está em foco e nada da Y8 está por cima.
  setPauseResync(() => {
    hold("away", false);
    hold("ad", false);
  });
  const w = window as unknown as { y8?: Y8Global };
  window.addEventListener(
    "y8sdk.ready",
    () => {
      if (sdk || !w.y8?.sdk || !appId()) return;
      try {
        sdk = w.y8.sdk();
        sdk.init(
          { appId: appId(), autoLogin: false },
          gameId() ? { gameId: gameId() } : undefined,
        );
        void Promise.resolve(sdk.getPlatformLocale?.())
          .then(applyLocale)
          .catch(() => {});
      } catch {
        sdk = undefined; // SDK com defeito: segue sem ele
      }
    },
    { once: true },
  );
  // O script é async: se ele chegou antes, o "ready" já passou; isto pede que avise de novo.
  w.y8?.emitReadyEvent?.();
}

let matches = 0;
/** Entrou numa partida: a partir da segunda da sessão pede um anúncio (a Y8 decide se mostra). */
export function y8MatchStart() {
  if (!isY8() || !sdk?.showAd || !gameId()) return;
  matches += 1;
  if (matches < 2) return;
  try {
    void Promise.resolve(
      sdk.showAd({
        type: "next",
        name: "match-start",
        beforeAd: () => hold("ad", true),
        afterAd: () => hold("ad", false),
        // Garante a volta mesmo se o "afterAd" não vier (o intervalo terminou de qualquer jeito).
        adBreakDone: () => hold("ad", false),
      }),
    ).catch(() => hold("ad", false));
  } catch {
    hold("ad", false);
  }
}

/** Testes: volta ao começo. */
export function resetY8ForTests() {
  sdk = undefined;
  matches = 0;
  holds.away = holds.ad = false;
  silent = false;
  setGamePaused(false);
  setPauseResync(undefined);
}
