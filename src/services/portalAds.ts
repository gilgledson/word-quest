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
import { isGameDistribution, platform } from "./platform";
import type { AdDriver, AdOutcome } from "./rewardedAds";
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
/** Quem espera o `SDK_READY` (o início do vídeo premiado). */
let readyWaiters: (() => void)[] = [];
/** O vídeo premiado foi assistido até o fim (`SDK_REWARDED_WATCH_COMPLETE`). */
let rewardedDone = false;
/** O SDK abriu algum anúncio desde o último pedido (`SDK_GAME_PAUSE`). */
let adOpened = false;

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
          readyWaiters.splice(0).forEach((fn) => fn());
          break;
        case "SDK_REWARDED_WATCH_COMPLETE":
          rewardedDone = true;
          break;
        case "SDK_GAME_PAUSE":
          adOpened = true;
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
/** Um vídeo premiado está tocando (a partida que começa agora não pede outro anúncio por cima). */
let rewardedShowing = false;
/**
 * Avisa da partida (`partida_*` em `screenOf`). Ao ENTRAR numa partida pede um anúncio (o 1º da
 * sessão é o que ativa o SDK no painel do portal; o SDK decide se mostra os seguintes).
 */
export function portalGameplay(inMatch: boolean) {
  if (inMatch === playing) return;
  playing = inMatch;
  const cfg = current();
  const sdk = cfg && win()[cfg.global];
  if (!inMatch || !ready || !cfg || !sdk || rewardedShowing) return;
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

/** Espera o `SDK_READY` por até `ms` (bloqueador de anúncio ou fora do portal: desiste). */
function whenReady(ms: number) {
  if (ready) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    readyWaiters.push(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

/** Segundos de espera pelo SDK antes de desistir do vídeo premiado nesta abertura. */
export const GD_READY_TIMEOUT_MS = 15_000;

/**
 * Vídeo premiado pelo SDK da GameDistribution (static.gamedistribution.com/developer/
 * rewarded-ad-rules-and-samples.pdf): só por escolha do jogador, nos mesmos botões do vídeo do app
 * (moedas grátis na loja, dobrar o prêmio do duelo, dicas). `preloadAd("rewarded")` diz se há vídeo;
 * a recompensa só vale com `SDK_REWARDED_WATCH_COMPLETE` (fechar antes não paga). Sem anúncio para
 * mostrar, o `showAd` termina normal (visto em 23/12/2026): sem `SDK_GAME_PAUSE`, o motivo é `no_ad`.
 * O som para no `SDK_GAME_PAUSE` como no anúncio comum.
 */
export function gdRewardedDriver(): AdDriver {
  const sdk = () =>
    win().gdsdk as
      | {
          showAd?: (type?: string) => unknown;
          preloadAd?: (type?: string) => unknown;
        }
      | undefined;
  return {
    async setup() {
      if (!isGameDistribution()) return false;
      startPortalAds();
      return whenReady(GD_READY_TIMEOUT_MS);
    },
    async load() {
      const s = sdk();
      if (!s?.showAd) return false;
      if (!s.preloadAd) return true;
      try {
        await s.preloadAd("rewarded");
        return true;
      } catch {
        return false;
      }
    },
    async show(): Promise<AdOutcome> {
      const s = sdk();
      if (!s?.showAd) return { earned: false, reason: "not_ready" };
      rewardedDone = false;
      adOpened = false;
      rewardedShowing = true;
      try {
        await s.showAd("rewarded");
      } catch {
        // Sem vídeo ou fechado: só paga se o SDK avisou que foi até o fim.
      } finally {
        rewardedShowing = false;
        setPaused(false);
      }
      if (rewardedDone) return { earned: true };
      return { earned: false, reason: adOpened ? "closed_early" : "no_ad" };
    },
  };
}

/** Testes: volta ao começo. */
export function resetPortalAdsForTests() {
  started = false;
  ready = false;
  playing = false;
  paused = false;
  rewardedDone = false;
  adOpened = false;
  rewardedShowing = false;
  readyWaiters = [];
  const w = win();
  delete w.GD_OPTIONS;
  delete w.SDK_OPTIONS;
  delete w.gdsdk;
  delete w.sdk;
}
