/**
 * Minijuegos / Miniplay (build `npm run build:minijuegos`; docs: ssl.miniplay.com/dev/docs).
 *
 * O jogo roda num iframe do site deles (minijuegos.com, miniplay.com, minijogos.com.br...), que manda
 * os dados pela URL (`mp_*`). A API deles ("LeChuck") vai no <head>, sem async (plugin do Vite).
 * - Idioma: o do site (`mp_locale`, ex.: es_ES). Sem ele (teste fora do site) fica o do navegador.
 * - Anúncio: `ads.showInterlevelAd`, só em pausa natural, ao entrar numa partida a partir da segunda
 *   da sessão, e só com o adTagURL que a Miniplay entrega (`VITE_MINIJUEGOS_AD_TAG`). No começo do
 *   anúncio o jogo congela e fica mudo; volta quando ele termina ou falha (regra da doc).
 * - Jogador: entra como visitante; o progresso fica no aparelho (IndexedDB), como no site. Login,
 *   pontuações e conquistas da Miniplay ficam para depois (eles criam as estatísticas a pedido).
 * Fora do build do Minijuegos nada disso roda; sem a API (bloqueador, fora do site) o jogo segue.
 */
import { isMinijuegos } from "./platform";
import { holdMusic } from "./music";
import { holdSfx } from "./sound";
import { setGamePaused, setPauseResync } from "./gamePause";
import { LANG_KEY, setLang } from "../i18n";
import { platformLanguage } from "./playgama";

interface LeChuck {
  events?: { onApiReady?(cb: () => void): void };
  ads?: {
    showInterlevelAd?(
      adTagUrl: string,
      onPlay: () => void,
      onEndedOk: (campaignCompleted?: boolean) => void,
      onEndedKo: () => void,
    ): void;
  };
}
type MiniWindow = Window & {
  LeChuckAPI?: new (options: object) => LeChuck;
  lechuck?: LeChuck;
};

const adTag = () => import.meta.env.VITE_MINIJUEGOS_AD_TAG ?? "";

let api: LeChuck | undefined;
let ready = false;
let adOn = false;
function holdAd(on: boolean) {
  if (adOn === on) return;
  adOn = on;
  holdMusic(on);
  holdSfx(on);
  // A partida congela (vez do rival e toques) até o anúncio fechar.
  setGamePaused(on);
}

const PLATFORM_LANG_KEY = "wordquest.minijuegosLang";
/** Idioma do site (`mp_locale`). A escolha feita no jogo vale enquanto o site não trocar de idioma. */
function applyLocale() {
  let locale: string | null = null;
  try {
    locale = new URLSearchParams(window.location.search).get("mp_locale");
  } catch {
    /* URL estranha: fica o idioma do navegador */
  }
  if (!locale) return;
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

/** Idioma do site já na abertura e a API deles, quando ficar pronta. */
export function initMinijuegos() {
  if (!isMinijuegos()) return;
  applyLocale();
  // Tocar na película: o toque chegou ao jogo, então nenhum anúncio está por cima.
  setPauseResync(() => holdAd(false));
  const w = window as MiniWindow;
  try {
    // Jogo hospedado por eles: a instância pode já existir (`lechuck`); senão, cria uma só.
    api = w.lechuck ?? (w.LeChuckAPI ? new w.LeChuckAPI({}) : undefined);
    if (api && !w.lechuck) w.lechuck = api;
    api?.events?.onApiReady?.(() => {
      ready = true;
    });
  } catch {
    api = undefined; // API com defeito: segue sem ela
  }
}

let matches = 0;
/** Entrou numa partida: a partir da segunda da sessão pede o anúncio entre partidas. */
export function minijuegosMatchStart() {
  if (!isMinijuegos() || !ready || !adTag() || !api?.ads?.showInterlevelAd)
    return;
  matches += 1;
  if (matches < 2) return;
  try {
    api.ads.showInterlevelAd(
      adTag(),
      () => holdAd(true),
      () => holdAd(false),
      () => holdAd(false),
    );
  } catch {
    holdAd(false);
  }
}

/** Testes: volta ao começo. */
export function resetMinijuegosForTests() {
  api = undefined;
  ready = false;
  matches = 0;
  adOn = false;
}
