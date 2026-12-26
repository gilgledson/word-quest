import { coinSource } from "./coinFlow";
/**
 * Vídeo premiado (AdMob, só quando o jogador escolhe assistir). No Android usa o plugin
 * `@capacitor-community/admob`: antes de iniciar o SDK pede o consentimento do formulário do Google
 * (UMP), que só aparece onde a lei exige. No navegador de desenvolvimento (localhost) o vídeo é
 * simulado, para testar o fluxo sem anúncio de verdade; na versão web publicada não há vídeo.
 *
 * As moedas entram só no aviso de recompensa do anúncio (vídeo assistido até o fim). Fechar antes
 * não paga nem gasta o limite do dia (ver `game/rewarded`).
 */
import { create } from "zustand";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { today } from "../data/catalog";
import {
  creditVideo,
  creditVideoHints,
  videosLeft,
  type RewardedPlace,
} from "../game/rewarded";
import { isPlus } from "../game/premium";
import { usePlayer } from "../stores/player";
import { track } from "./telemetry";
import { rewardedEnabled, rewardedUnit } from "./adsConfig";
import { rewardedT as t } from "../i18n/screens";
import { mediationAvailable, mediationRewardedDriver } from "./mediation";
import { isGameDistribution, isPlayKovo } from "./platform";
import { gdRewardedDriver } from "./portalAds";
import { playkovoRewardedDriver } from "./playkovo";

export type AdOutcome = { earned: true } | { earned: false; reason: string };

/** Etapa em que o vídeo deixou de ficar disponível (evento `rewarded_unavailable`). */
export type AdStage = "plugin" | "consent" | "init" | "load";

/** Falha com a etapa e o código do SDK (ex.: 3 = sem anúncio para mostrar agora). */
export class AdUnavailable extends Error {
  constructor(
    readonly stage: AdStage,
    readonly code = "",
    message = "",
  ) {
    super(message || stage);
  }
}
/** Etapa e código de um erro qualquer vindo do SDK (sem etapa conhecida, vale `fallback`). */
const unavailable = (e: unknown, fallback: AdStage) => {
  if (e instanceof AdUnavailable) return e;
  const err = (e ?? {}) as { code?: unknown; message?: unknown };
  return new AdUnavailable(
    fallback,
    err.code === undefined ? "" : String(err.code),
    typeof err.message === "string" ? err.message : String(e ?? ""),
  );
};

/** Quem toca o vídeo: o AdMob no Android, a simulação no navegador (e um falso nos testes). */
export interface AdDriver {
  /** Consentimento e início do SDK; `false` (ou `AdUnavailable`) = sem anúncios neste aparelho. */
  setup(): Promise<boolean>;
  /** Carrega um vídeo; `false` (ou `AdUnavailable`) se não veio nenhum. */
  load(): Promise<boolean>;
  /** Mostra o vídeo carregado e diz se o jogador ganhou a recompensa. */
  show(): Promise<AdOutcome>;
  /**
   * Avisa sempre que um vídeo fica pronto, mesmo fora de uma carga (a mediação segue baixando
   * depois que `load` desistiu de esperar). Opcional: o AdMob direto só carrega quando pedido.
   */
  onLoaded?(fn: () => void): void;
}

interface RewardedStore {
  /** Há um vídeo carregado, pronto para tocar. */
  ready: boolean;
  /** Um vídeo está abrindo ou tocando. */
  busy: boolean;
  /**
   * O primeiro vídeo da abertura ainda está carregando (a tela inicial mostra o banner em shimmer).
   * Só a primeira tentativa: as novas, um minuto depois, carregam em silêncio.
   */
  loading: boolean;
}
export const useRewarded = create<RewardedStore>(() => ({
  ready: false,
  busy: false,
  loading: false,
}));

const native = () => Capacitor.isNativePlatform();
/** A simulação vale só no navegador de desenvolvimento, nunca na web publicada. */
const canSimulate = () =>
  !native() &&
  typeof location !== "undefined" &&
  (import.meta.env.DEV ||
    ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname));

/**
 * Consentimento pelo formulário do Google (UMP, a mensagem configurada no AdMob): em português e só
 * onde a lei exige (Europa). Vale para o AdMob direto e para a mediação, que lê a mesma resposta.
 * Quem chama já faz isso uma vez por abertura; sem resposta que permita anúncios, `AdUnavailable`
 * ("consent").
 */
export async function askAdConsent(): Promise<void> {
  if (!Capacitor.isPluginAvailable("AdMob")) return;
  const { AdMob, AdmobConsentStatus } =
    await import("@capacitor-community/admob");
  let info;
  try {
    info = await AdMob.requestConsentInfo();
    if (
      info.status === AdmobConsentStatus.REQUIRED &&
      info.isConsentFormAvailable
    )
      info = await AdMob.showConsentForm();
  } catch (e) {
    // O pedido de consentimento falha sem a mensagem configurada no AdMob ("no form(s)
    // configured") ou sem rede para buscá-la. Isso não pode derrubar o vídeo: fora da Europa o
    // consentimento nem é exigido, e o SDK decide sozinho que anúncio pode mostrar. Fica só o
    // registro, para saber quando acontece.
    const u = unavailable(e, "consent");
    track("rewarded_consent_error", {
      code: u.code || "none",
      reason: u.message.slice(0, 90),
    });
    info = undefined;
  }
  if (info && !info.canRequestAds)
    throw new AdUnavailable("consent", info.status, "cannot_request_ads");
}

/** AdMob no Android. Versões antigas do app (sem o plugin) ficam sem vídeo. */
export function admobDriver(): AdDriver {
  const plugin = () => import("@capacitor-community/admob");
  const unit = rewardedUnit();
  return {
    async setup() {
      if (!Capacitor.isPluginAvailable("AdMob"))
        throw new AdUnavailable("plugin", "", "no_plugin");
      await askAdConsent();
      const { AdMob } = await plugin();
      try {
        await AdMob.initialize({ initializeForTesting: unit.isTesting });
      } catch (e) {
        throw unavailable(e, "init");
      }
      return true;
    },
    async load() {
      const { AdMob } = await plugin();
      try {
        await AdMob.prepareRewardVideoAd(unit);
        return true;
      } catch (e) {
        throw unavailable(e, "load");
      }
    },
    async show() {
      const { AdMob, RewardAdPluginEvents: E } = await plugin();
      let earned = false;
      const handles: PluginListenerHandle[] = [];
      return new Promise<AdOutcome>((resolve) => {
        let done = false;
        const finish = (o: AdOutcome) => {
          if (done) return;
          done = true;
          handles.forEach((h) => void h.remove());
          resolve(o);
        };
        void (async () => {
          handles.push(
            await AdMob.addListener(E.Rewarded, () => {
              earned = true;
            }),
            // A recompensa costuma chegar antes do fechamento; a folga cobre a ordem trocada.
            await AdMob.addListener(E.Dismissed, () =>
              setTimeout(
                () =>
                  finish(
                    earned
                      ? { earned: true }
                      : { earned: false, reason: "closed_early" },
                  ),
                300,
              ),
            ),
            await AdMob.addListener(E.FailedToShow, () =>
              finish({ earned: false, reason: "show_failed" }),
            ),
          );
          AdMob.showRewardVideoAd().catch(() =>
            finish({ earned: false, reason: "show_failed" }),
          );
        })().catch(() => finish({ earned: false, reason: "show_failed" }));
      });
    },
  };
}

/** Segundos do vídeo simulado até a recompensa. */
export const SIM_SECONDS = 3;

/** Vídeo simulado: uma tela por cima com contagem; fechar antes do fim não paga. */
function simDriver(): AdDriver {
  return {
    setup: async () => true,
    load: () => new Promise((r) => setTimeout(() => r(true), 500)),
    show: () =>
      new Promise<AdOutcome>((resolve) => {
        let left = SIM_SECONDS;
        let earned = false;
        const box = document.createElement("div");
        box.className = "rewarded-sim";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.setAttribute("aria-label", t.simTitle);
        box.innerHTML = `<div class="rewarded-sim-card"><b></b><p aria-live="polite"></p><button type="button" class="button primary"></button></div>`;
        const [title, text, close] = [
          box.querySelector("b")!,
          box.querySelector("p")!,
          box.querySelector("button")!,
        ];
        title.textContent = t.simTitle;
        close.textContent = t.simClose;
        const paint = () => {
          text.textContent = earned ? t.simDone : t.simWait(left);
        };
        paint();
        const timer = setInterval(() => {
          left--;
          if (left <= 0) {
            earned = true;
            clearInterval(timer);
          }
          paint();
        }, 1000);
        close.onclick = () => {
          clearInterval(timer);
          box.remove();
          resolve(
            earned
              ? { earned: true }
              : { earned: false, reason: "closed_early" },
          );
        };
        document.body.append(box);
        close.focus();
      }),
  };
}

let driver: AdDriver | undefined;
let started: Promise<void> | undefined;
/** O SDK começou (consentimento e início ok): só então vale tentar carregar de novo. */
let setupOk = false;
/** O início do SDK falhou nesta abertura: não há vídeo a caminho (o "Carregando vídeo…" não aparece). */
let setupFailed = false;
/** Uma carga em andamento (as novas tentativas não se sobrepõem). */
let loadingNow = false;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
/** Quando foi a última nova tentativa pedida pela volta ao app ou por uma tela. */
let lastRetry = -Infinity;
/**
 * Uma espera pelo vídeo vai da primeira carga sem vídeo pronto até ele ficar pronto. Na mediação, as
 * novas tentativas não pedem outro anúncio: só esperam de novo o mesmo carregamento. Por isso o
 * "não carregou a tempo" conta uma vez por espera (antes contava a cada 30 s, ~6 por jogador), e
 * o `rewarded_ready` diz quantas vezes a espera estourou (`waits`) e quanto durou (`wait_s`).
 */
let waitStart: number | undefined;
let waitTimeouts = 0;
let listening = false;
const RETRY_MS = 60_000;
const MAX_RETRIES = 3;
/** Intervalo mínimo entre as novas tentativas da volta ao app ou de uma tela que oferece o vídeo. */
export const RETRY_GAP_MS = 30_000;

/** O que pediu a carga: a abertura do app, a volta ao app ou uma tela que oferece o vídeo. */
export type LoadFrom = "open" | "resume" | "screen";

/** Troca quem toca o vídeo (testes). Também zera o início, para `startRewarded` rodar de novo. */
export function setAdDriver(d: AdDriver | undefined) {
  driver = d;
  started = undefined;
  setupOk = false;
  setupFailed = false;
  loadingNow = false;
  retries = 0;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  lastRetry = -Infinity;
  waitStart = undefined;
  waitTimeouts = 0;
  useRewarded.setState({ ready: false, busy: false, loading: false });
}

/** Motivo da mediação quando o vídeo não ficou pronto dentro da espera. */
export const NOT_LOADED_IN_TIME = "not_loaded_in_time";

/** Parâmetros da espera para o `rewarded_ready` (só se ela estourou) e começa outra. */
function endWait(now = Date.now()): Record<string, number> {
  const extra: Record<string, number> =
    waitTimeouts > 0 && waitStart !== undefined
      ? {
          waits: waitTimeouts,
          wait_s: Math.round((now - waitStart) / 1000),
        }
      : {};
  waitStart = undefined;
  waitTimeouts = 0;
  return extra;
}

/**
 * Por que o vídeo não ficou disponível (diagnóstico): a etapa (plugin, consentimento, início do SDK
 * ou carga), o código do SDK e a tentativa. Sem isso, um vídeo que não carrega some em silêncio.
 */
function reportUnavailable(
  e: unknown,
  fallback: AdStage,
  attempt = 0,
  from: LoadFrom = "open",
) {
  const u = unavailable(e, fallback);
  if (u.message === NOT_LOADED_IN_TIME && waitTimeouts++ > 0) return;
  track("rewarded_unavailable", {
    step: u.stage,
    code: u.code || "none",
    reason: u.message.slice(0, 90),
    attempt,
    ...(from !== "open" && { from }),
  });
}

async function load(from: LoadFrom = "open") {
  if (!driver || loadingNow || useRewarded.getState().ready) return;
  loadingNow = true;
  waitStart ??= Date.now();
  const attempt = retries;
  const ok = await driver.load().catch((e) => {
    reportUnavailable(e, "load", attempt, from);
    return false;
  });
  loadingNow = false;
  useRewarded.setState({ ready: ok, loading: false });
  if (ok)
    track("rewarded_ready", {
      attempt,
      ...(from !== "open" && { from }),
      ...endWait(),
    });
  if (!ok && retries++ < MAX_RETRIES)
    retryTimer = setTimeout(() => void load(from), RETRY_MS);
}

/**
 * Nova tentativa de carregar o vídeo, quando o jogador volta ao app ou abre uma tela que o oferece.
 * Muitas falhas são passageiras (rede, "Unable to obtain a JavascriptEngine" logo na abertura), e as 3
 * tentativas da abertura acabam em poucos minutos. Só vale com o SDK iniciado, sem vídeo pronto nem
 * carga em andamento, e no máximo uma vez a cada `RETRY_GAP_MS`. Devolve se tentou.
 */
export function retryRewarded(from: LoadFrom, now = Date.now()) {
  if (!rewardedEnabled() || !driver || !setupOk || loadingNow) return false;
  const { ready, busy } = useRewarded.getState();
  if (ready || busy || now - lastRetry < RETRY_GAP_MS) return false;
  lastRetry = now;
  clearTimeout(retryTimer);
  retries = 0;
  void load(from);
  return true;
}

/**
 * Vídeo que ficou pronto depois que a carga desistiu de esperar (a mediação continua baixando):
 * o botão aparece na hora, sem esperar a próxima tentativa. `rewarded_ready` com `from: "late"`.
 */
function lateLoaded(d: AdDriver) {
  if (driver !== d || !setupOk || loadingNow) return;
  const { ready, busy } = useRewarded.getState();
  if (ready || busy) return;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  retries = 0;
  useRewarded.setState({ ready: true, loading: false });
  track("rewarded_ready", { attempt: 0, from: "late", ...endWait() });
}

/** A volta ao app (o Android avisa a página pelo `visibilitychange`) pede uma nova tentativa. */
function listenResume() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") retryRewarded("resume");
  });
}

/**
 * Prepara o vídeo premiado (uma vez por abertura): consentimento, SDK e o primeiro vídeo. Com a
 * opção desligada, ou sem anúncio neste aparelho, nada acontece e os botões não aparecem. Chamado de
 * novo (uma tela que oferece o vídeo abriu), tenta carregar outra vez se o vídeo não veio.
 */
export function startRewarded() {
  if (!rewardedEnabled()) return Promise.resolve();
  if (started) {
    retryRewarded("screen");
    return started;
  }
  return (started = (async () => {
    driver ??= isGameDistribution()
      ? gdRewardedDriver()
      : isPlayKovo()
        ? playkovoRewardedDriver()
        : native()
          ? mediationAvailable()
            ? mediationRewardedDriver()
            : admobDriver()
          : canSimulate()
            ? simDriver()
            : undefined;
    if (!driver) return;
    useRewarded.setState({ loading: true });
    const ok = await driver.setup().catch((e) => {
      reportUnavailable(e, "init");
      return false;
    });
    setupOk = ok;
    setupFailed = !ok;
    if (ok) {
      listenResume();
      const d = driver;
      d.onLoaded?.(() => lateLoaded(d));
      lastRetry = Date.now();
      await load();
    } else useRewarded.setState({ loading: false });
  })());
}

/**
 * Há um vídeo a caminho: a opção está ligada, este aparelho tem quem toque o vídeo, o SDK não falhou
 * ao iniciar e o vídeo ainda não ficou pronto. Base do "Carregando vídeo…" (20/12/2026).
 */
export function videoOnTheWay() {
  if (!rewardedEnabled() || !driver || setupFailed) return false;
  const { ready, busy } = useRewarded.getState();
  return !ready && !busy;
}

/**
 * Pode oferecer o vídeo agora: opção ligada, vídeo carregado (ou jogador Plus, que pega as moedas
 * sem assistir) e limite do dia não alcançado.
 */
export const canOffer = (ready: boolean, left: number) =>
  rewardedEnabled() &&
  (ready || isPlus(usePlayer.getState().player)) &&
  left > 0;

/**
 * Toca o vídeo e, só se ele for assistido até o fim, credita `coins` moedas (com `doubleKey`, marca
 * a partida como dobrada). Depois carrega o próximo vídeo.
 */
export async function watchRewarded(
  place: RewardedPlace,
  coins: number,
  doubleKey?: string,
  /** Paga dicas (saldo `videoHints`) no lugar das moedas: o vídeo do aviso da Dica. */
  hints?: number,
): Promise<AdOutcome> {
  const fail = (reason: string): AdOutcome => {
    track("rewarded_failed", { place, reason });
    return { earned: false, reason };
  };
  const { ready, busy } = useRewarded.getState();
  if (busy) return { earned: false, reason: "busy" };
  if (!rewardedEnabled()) return fail("not_ready");
  if (videosLeft(usePlayer.getState().player.rewarded, today()) <= 0)
    return fail("limit");
  // Plus: as moedas entram sem vídeo (o limite do dia continua).
  if (isPlus(usePlayer.getState().player)) {
    coinSource("plus_video");
    usePlayer
      .getState()
      .update((p) =>
        hints
          ? creditVideoHints(p, today(), hints)
          : creditVideo(p, today(), coins, doubleKey),
      );
    track("plus_video_claimed", { place, coins, ...(hints ? { hints } : {}) });
    return { earned: true };
  }
  if (!driver || !ready) return fail("not_ready");
  useRewarded.setState({ busy: true, ready: false });
  track("rewarded_started", { place });
  let outcome: AdOutcome;
  try {
    outcome = await driver.show();
  } catch {
    outcome = { earned: false, reason: "show_failed" };
  }
  useRewarded.setState({ busy: false });
  clearTimeout(retryTimer);
  retries = 0;
  void load();
  if (!outcome.earned) return fail(outcome.reason);
  if (hints) {
    usePlayer.getState().update((p) => creditVideoHints(p, today(), hints));
    track("rewarded_earned", { place, coins: 0, hints });
    return outcome;
  }
  coinSource("video");
  usePlayer.getState().update((p) => creditVideo(p, today(), coins, doubleKey));
  track("rewarded_earned", { place, coins });
  return outcome;
}
