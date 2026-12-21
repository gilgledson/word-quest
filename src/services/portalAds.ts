/**
 * Anúncios dos portais de distribuição (planos: docs/planos/gamedistribution-envio.md): GameDistribution
 * e GameMonetize usam o mesmo modelo de SDK (o da GameMonetize deriva do da GameDistribution):
 * - um objeto de opções na `window` com o `gameId` e `onEvent`, antes do script, que carrega uma vez,
 *   no início;
 * - anúncio só depois de `SDK_READY` e a partir de um toque do jogador, fora da partida: aqui, ao
 *   entrar numa partida (o toque em Jogar/Próxima fase/Revanche). O SDK controla o intervalo;
 * - em `SDK_GAME_PAUSE` o jogo fica MUDO; em `SDK_GAME_START` volta (regra obrigatória dos dois).
 * Qualquer falha do SDK (bloqueado, fora do portal, sem id) é ignorada: o jogo segue igual.
 */
import { platform } from "./platform";
import { holdMusic } from "./music";
import { holdSfx } from "./sound";

interface PortalSdk {
  /** Id da tag <script>, o objeto de opções e o objeto do SDK na `window`. */
  scriptId: string;
  url: string;
  options: "GD_OPTIONS" | "SDK_OPTIONS";
  global: "gdsdk" | "sdk";
  /** Mostra um anúncio comum (intersticial). */
  show(sdk: Record<string, unknown>): unknown;
}

/** github.com/GameDistribution/GD-HTML5/wiki */
export const GD_SDK_URL = "https://html5.api.gamedistribution.com/main.min.js";
/** github.com/MonetizeGame/GameMonetize.com-SDK */
export const GM_SDK_URL = "https://api.gamemonetize.com/sdk.js";

const SDKS: Partial<Record<ReturnType<typeof platform>, PortalSdk>> = {
  gamedistribution: {
    scriptId: "gamedistribution-jssdk",
    url: GD_SDK_URL,
    options: "GD_OPTIONS",
    global: "gdsdk",
    show: (s) => (s.showAd as () => unknown)(),
  },
  gamemonetize: {
    scriptId: "gamemonetize-sdk",
    url: GM_SDK_URL,
    options: "SDK_OPTIONS",
    global: "sdk",
    show: (s) => (s.showBanner as () => unknown)(),
  },
};

interface SdkOptions {
  gameId: string;
  onEvent(e: { name: string }): void;
}
type PortalWindow = Window & {
  GD_OPTIONS?: SdkOptions;
  SDK_OPTIONS?: SdkOptions;
  gdsdk?: Record<string, unknown>;
  sdk?: Record<string, unknown>;
};
const win = () => window as PortalWindow;

/** O SDK de anúncios deste build (só nos portais que têm um). */
const current = () => SDKS[platform()];

let started = false;
let ready = false;
let paused = false;

/** O anúncio começou ou terminou: som e música param e voltam junto. */
function setPaused(on: boolean) {
  if (paused === on) return;
  paused = on;
  holdMusic(on);
  holdSfx(on);
}

/** Um anúncio está na tela (o jogo fica mudo). */
export const portalAdShowing = () => paused;

/** Carrega o SDK do portal (uma vez). Fora dos portais ou sem id do jogo, não faz nada. */
export function startPortalAds() {
  const cfg = current();
  const gameId = import.meta.env.VITE_PORTAL_GAME_ID;
  if (started || !cfg || !gameId || typeof document === "undefined") return;
  started = true;
  win()[cfg.options] = {
    gameId,
    onEvent(e) {
      switch (e.name) {
        case "SDK_READY":
          ready = true;
          break;
        case "SDK_GAME_PAUSE":
          setPaused(true);
          break;
        case "SDK_GAME_START":
        case "SDK_ERROR":
        case "AD_ERROR":
        case "ALL_ADS_COMPLETED":
          setPaused(false);
          break;
      }
    },
  };
  const s = document.createElement("script");
  s.id = cfg.scriptId;
  s.src = cfg.url;
  s.async = true;
  document.head.appendChild(s);
}

let playing = false;
/**
 * Avisa da partida (`partida_*` em `screenOf`). Ao ENTRAR numa partida pede um anúncio (o 1º da
 * sessão é o que ativa o SDK no painel do portal; o SDK decide se mostra os seguintes).
 */
export function portalGameplay(inMatch: boolean) {
  if (inMatch === playing) return;
  playing = inMatch;
  const cfg = current();
  const sdk = cfg && win()[cfg.global];
  if (!inMatch || !ready || !cfg || !sdk) return;
  try {
    void Promise.resolve(cfg.show(sdk))
      .catch(() => {})
      .finally(() => {
        // A GameDistribution resolve a promessa no fim do anúncio; a GameMonetize só avisa por evento.
        if (cfg.global === "gdsdk") setPaused(false);
      });
  } catch {
    setPaused(false);
  }
}

/** Testes: volta ao começo. */
export function resetPortalAdsForTests() {
  started = false;
  ready = false;
  playing = false;
  paused = false;
  const w = win();
  delete w.GD_OPTIONS;
  delete w.SDK_OPTIONS;
  delete w.gdsdk;
  delete w.sdk;
}
