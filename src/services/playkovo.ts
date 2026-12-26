/**
 * SDK do PlayKovo (build `npm run build:playkovo`; docs: developer.playkovo.com/sdk).
 *
 * - O script do SDK vai no <head>, antes do jogo (plugin do Vite), e é o mesmo no site, no portal e
 *   no app Android/iOS deles (lá ele mesmo troca para os anúncios nativos).
 * - `init()` uma vez, na abertura. Sem o SDK (bloqueador de anúncios, fora do PlayKovo) o jogo segue
 *   igual, sem anúncio e sem recompensa falsa (regra da doc: nada de "mock" do jogo).
 * - Pausa e som: assinamos `pause`/`resume` e `audio`, então a pausa é nossa (regra da doc: quem
 *   assina se pausa sozinho). A partida congela e fica muda; volta quando o PlayKovo avisa.
 * - Carregamento e partida: `loadingStart`/`loadingFinished` na abertura e `gameplayStart`/
 *   `gameplayStop` ao entrar e sair de uma partida.
 * - Anúncio comum: só em pausa natural, ao entrar numa partida a partir da segunda da sessão, com
 *   no mínimo `INTERSTITIAL_GAP_MS` entre um e outro. Nunca durante a partida.
 * - Vídeo premiado: só por escolha do jogador, nos mesmos botões do vídeo do app; a recompensa só
 *   vale com `onReward` (nunca pelo toque no botão).
 * - O progresso fica no aparelho (IndexedDB), como no site e na Y8.
 */
import { isPlayKovo } from "./platform";
import { holdMusic } from "./music";
import { holdSfx } from "./sound";
import { setGamePaused, setPauseResync } from "./gamePause";
import type { AdDriver, AdOutcome } from "./rewardedAds";

interface AdCallbacks {
  placement: string;
  onClose?: () => void;
  onReward?: () => void;
  onError?: (e?: unknown) => void;
}
interface PlayKovoSdk {
  init(): Promise<unknown> | unknown;
  showInterstitial?(opts: AdCallbacks): Promise<unknown> | unknown;
  showRewarded?(opts: AdCallbacks): Promise<unknown> | unknown;
  isRewardedReady?(): Promise<boolean> | boolean;
  on?(event: string, fn: (data?: { muted?: boolean }) => void): unknown;
  loadingStart?(): unknown;
  loadingFinished?(): unknown;
  gameplayStart?(): unknown;
  gameplayStop?(): unknown;
}

/** Intervalo mínimo entre dois anúncios comuns (o mesmo do app). */
export const INTERSTITIAL_GAP_MS = 3 * 60_000;
/** Espera máxima pelo `init()` antes de desistir do vídeo premiado nesta abertura. */
export const PLAYKOVO_INIT_TIMEOUT_MS = 15_000;

const global = () =>
  (window as unknown as { PlayKovoSDK?: PlayKovoSdk }).PlayKovoSDK;

let sdk: PlayKovoSdk | undefined;
let ready: Promise<boolean> | undefined;
const holds = { platform: false, ad: false, muted: false };
let silent = false;
let frozen = false;
function hold(key: keyof typeof holds, on: boolean) {
  if (holds[key] === on) return;
  holds[key] = on;
  const quiet = holds.platform || holds.ad || holds.muted;
  if (silent !== quiet) {
    silent = quiet;
    holdMusic(quiet);
    holdSfx(quiet);
  }
  // O som desligado pelo jogador no PlayKovo não congela a partida; pausa e anúncio, sim.
  const freeze = holds.platform || holds.ad;
  if (frozen !== freeze) {
    frozen = freeze;
    setGamePaused(freeze);
  }
}

/** Inicia o SDK (uma vez, na abertura). Fora do build do PlayKovo não faz nada. */
export function initPlayKovo() {
  if (!isPlayKovo() || ready) return;
  const s = global();
  if (!s?.init) {
    ready = Promise.resolve(false);
    return;
  }
  sdk = s;
  try {
    s.on?.("pause", () => hold("platform", true));
    s.on?.("resume", () => hold("platform", false));
    s.on?.("audio", (d) => hold("muted", !!d?.muted));
    s.loadingStart?.();
  } catch {
    /* SDK com defeito: segue sem os avisos */
  }
  // Tocar na película: o toque chegou ao jogo, então nada do PlayKovo está por cima.
  setPauseResync((byTouch) => {
    if (!byTouch) return;
    hold("platform", false);
    hold("ad", false);
  });
  ready = Promise.resolve()
    .then(() => s.init())
    .then(
      () => true,
      () => false,
    );
}

/** O jogo ficou interativo (fim do carregamento). */
export function playkovoGameReady() {
  if (!isPlayKovo() || !sdk) return;
  try {
    sdk.loadingFinished?.();
  } catch {
    /* ignora */
  }
}

let playing = false;
let matches = 0;
let lastAd = 0;
let rewardedShowing = false;
/**
 * Entrou numa partida ou saiu dela. Ao entrar, avisa `gameplayStart` e, a partir da segunda partida
 * da sessão, pede um anúncio comum (nunca com outro anúncio na tela nem antes do intervalo).
 */
export function playkovoGameplay(inMatch: boolean) {
  if (!isPlayKovo() || !sdk || inMatch === playing) return;
  playing = inMatch;
  try {
    if (inMatch) sdk.gameplayStart?.();
    else sdk.gameplayStop?.();
  } catch {
    /* ignora */
  }
  if (!inMatch) return;
  matches += 1;
  const now = Date.now();
  if (
    matches < 2 ||
    rewardedShowing ||
    holds.ad ||
    !sdk.showInterstitial ||
    (lastAd && now - lastAd < INTERSTITIAL_GAP_MS)
  )
    return;
  lastAd = now;
  const done = () => hold("ad", false);
  hold("ad", true);
  try {
    void Promise.resolve(
      sdk.showInterstitial({
        placement: "match_start",
        onClose: done,
        onError: done,
      }),
    )
      .catch(() => {})
      .finally(done);
  } catch {
    done();
  }
}

/** Espera o `init()` por até `ms`. */
function whenReady(ms: number) {
  if (!ready) return Promise.resolve(false);
  return Promise.race([
    ready,
    new Promise<boolean>((r) => setTimeout(() => r(false), ms)),
  ]);
}

/** Vídeo premiado pelo SDK do PlayKovo, nos mesmos botões do vídeo do app. */
export function playkovoRewardedDriver(): AdDriver {
  return {
    async setup() {
      if (!isPlayKovo()) return false;
      initPlayKovo();
      return whenReady(PLAYKOVO_INIT_TIMEOUT_MS);
    },
    async load() {
      const s = sdk;
      if (!s?.showRewarded) return false;
      if (!s.isRewardedReady) return true;
      try {
        return !!(await s.isRewardedReady());
      } catch {
        return true;
      }
    },
    async show(): Promise<AdOutcome> {
      const s = sdk;
      if (!s?.showRewarded) return { earned: false, reason: "not_ready" };
      let earned = false;
      let failed = false;
      rewardedShowing = true;
      hold("ad", true);
      try {
        await s.showRewarded({
          placement: "reward",
          onReward: () => {
            earned = true;
          },
          onError: () => {
            failed = true;
          },
        });
      } catch {
        failed = true;
      } finally {
        rewardedShowing = false;
        hold("ad", false);
      }
      if (earned) return { earned: true };
      return { earned: false, reason: failed ? "no_ad" : "closed_early" };
    },
  };
}

/** Testes: volta ao começo. */
export function resetPlayKovoForTests() {
  sdk = undefined;
  ready = undefined;
  playing = false;
  matches = 0;
  lastAd = 0;
  rewardedShowing = false;
  holds.platform = holds.ad = holds.muted = false;
  silent = false;
  frozen = false;
  setGamePaused(false);
  setPauseResync(undefined);
}
