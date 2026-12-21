/**
 * Vídeos pela mediação do Appodeal (AdMob, AppLovin, Unity, Mintegral e ironSource disputam cada
 * anúncio). Só nas versões da loja que trazem o plugin nativo `AdMediation`
 * (`AdMediationPlugin.java`); nas mais antigas o jogo continua com o AdMob direto. Assim, onde o
 * SDK do Google falha no aparelho ("Unable to obtain a JavascriptEngine"), outra rede ainda entrega.
 *
 * O consentimento vem antes, pelo formulário do Google (`askAdConsent`), que só aparece na Europa;
 * no Brasil (LGPD) o Google não mostra nada e o próprio Appodeal exibe o formulário dele ao
 * iniciar, o que é esperado (confirmado pelo suporte). Os vídeos ficam em cache automático: o SDK
 * carrega o próximo e tenta de novo sozinho; aqui só se espera o aviso de que ficou pronto.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { AdDriver, AdOutcome } from "./rewardedAds";
import { AdUnavailable, askAdConsent, NOT_LOADED_IN_TIME } from "./rewardedAds";
import type { BreakDriver } from "./interstitialAds";
import { track } from "./telemetry";

type AdType = "rewarded" | "interstitial";
interface ShowResult {
  shown: boolean;
  earned: boolean;
  reason?: string;
}
export interface MediationPlugin {
  initialize(o?: { testing?: boolean }): Promise<{ errors: string[] }>;
  isLoaded(o: { type: AdType }): Promise<{ loaded: boolean }>;
  showRewarded(): Promise<ShowResult>;
  showInterstitial(): Promise<ShowResult>;
  addListener(
    event: "loaded" | "failedToLoad",
    fn: (e: { type: AdType }) => void,
  ): Promise<{ remove(): Promise<void> }>;
  addListener(
    event: "consent",
    fn: (e: ConsentEvent) => void,
  ): Promise<{ remove(): Promise<void> }>;
}
/** Passo do formulário de consentimento do Appodeal (LGPD no Brasil), avisado pelo plugin. */
export interface ConsentEvent {
  stage: "required" | "shown" | "closed" | "not_required" | "error";
  status?: string;
  detail?: string;
}

let plugin: MediationPlugin = registerPlugin<MediationPlugin>("AdMediation");

/** Troca o plugin (testes). */
export function setMediationPlugin(p: MediationPlugin) {
  plugin = p;
  initialized = undefined;
  consentHeard = false;
  startedOnce = false;
}

/** Esta versão do app traz a mediação. */
export const mediationAvailable = () =>
  Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("AdMediation");

/** Quanto se espera um vídeo ficar pronto antes de dar a carga como falha (o SDK segue tentando). */
export const MEDIATION_LOAD_WAIT_MS = 30_000;

/**
 * Mede o formulário do Appodeal: `ad_consent_required` (precisa responder), `ad_consent_shown`
 * (apareceu), `ad_consent_closed` (respondeu; o `status` do SDK nessa hora ainda é o antigo, por
 * isso não vai no evento) e `ad_consent_error`.
 * Quem tem `shown` sem `closed` saiu do jogo com o formulário na tela.
 */
function onConsent(e: ConsentEvent) {
  if (e.stage === "required") track("ad_consent_required");
  else if (e.stage === "shown") track("ad_consent_shown");
  else if (e.stage === "closed") track("ad_consent_closed");
  else if (e.stage === "error")
    track("ad_consent_error", { reason: (e.detail ?? "").slice(0, 90) });
}

let consentHeard = false;
/** Ouve o formulário uma vez só, mesmo que o início do SDK seja tentado de novo. */
async function listenConsent() {
  if (consentHeard) return;
  consentHeard = true;
  await plugin.addListener("consent", onConsent).catch(() => {
    consentHeard = false;
  });
}

/** Quem pediu o início: abertura do app, fim da 1ª partida ou o primeiro vídeo. */
export type MediationStartFrom = "app_open" | "first_match" | "video";
let startedOnce = false;

/**
 * Mede quantos jogadores chegam a ligar o Appodeal (e o AppsFlyer junto): `mediation_started`
 * (`from`, `errors` = redes que falharam, `secs` desde o pedido) na primeira vez em que liga nesta
 * abertura do app, ou `mediation_start_error` (`from`, `reason`). Comparado com as instalações do
 * GA4, diz que parte delas o AppsFlyer enxerga.
 */
function trackStart(
  from: MediationStartFrom,
  t0: number,
  errors?: string[],
  fail?: unknown,
) {
  if (startedOnce) return;
  if (fail === undefined) {
    startedOnce = true;
    track("mediation_started", {
      from,
      errors: String(errors?.length ?? 0),
      secs: String(Math.round((Date.now() - t0) / 1000)),
    });
  } else
    track("mediation_start_error", {
      from,
      reason: (fail instanceof Error ? fail.message : String(fail ?? "")).slice(
        0,
        90,
      ),
    });
}

let initialized: Promise<void> | undefined;
/** Consentimento e início do SDK, uma vez; erros de uma rede não impedem as outras. */
function init(from: MediationStartFrom = "video") {
  const t0 = Date.now();
  initialized ??= askAdConsent()
    // Versões da loja sem o aviso simplesmente não o enviam; falha ao ouvir não impede os vídeos.
    .then(() => listenConsent())
    .then(() => plugin.initialize())
    .then(
      (r) => trackStart(from, t0, r?.errors),
      (e: unknown) => {
        initialized = undefined;
        trackStart(from, t0, undefined, e ?? "erro");
        if (e instanceof AdUnavailable) throw e;
        throw new AdUnavailable(
          "init",
          "mediation",
          e instanceof Error ? e.message : String(e ?? ""),
        );
      },
    );
  return initialized;
}

/** Espera após o fim da partida antes de ligar o SDK: a janela de consentimento não cobre a festa. */
export const EARLY_START_DELAY_MS = 3_000;
/** Espera após a primeira tela aparecer, para o SDK não disputar a abertura do app. */
export const APP_OPEN_START_DELAY_MS = 2_000;

/**
 * Liga o Appodeal cedo, sem esperar o primeiro vídeo. Junto com ele sobe o AppsFlyer (adaptador
 * do Appodeal), que só conta a instalação de quem teve o SDK ligado. Desde 15/12/2026 ligava ao fim
 * da 1ª partida; em 21/12/2026 o dono aprovou ligar já ao abrir o app (`app_open`), porque quem
 * saía antes de terminar a 1ª partida sumia da atribuição (Meta, Google, Appodeal Accelerator).
 * A janela de consentimento do Appodeal (LGPD no Brasil, GDPR na Europa) passa a aparecer na
 * abertura. O fim da 1ª partida continua pedindo (`first_match`) caso a abertura tenha falhado.
 * Falhas ficam para o próximo pedido ou o primeiro vídeo tentar de novo.
 */
export function startMediationEarly(from: MediationStartFrom = "first_match") {
  if (!mediationAvailable()) return;
  void init(from).catch(() => {});
}

/** Espera o vídeo do tipo ficar pronto; sem vídeo a tempo, `false` (o SDK continua tentando). */
async function waitLoaded(type: AdType, ms = MEDIATION_LOAD_WAIT_MS) {
  await init();
  if ((await plugin.isLoaded({ type })).loaded) return true;
  return new Promise<boolean>((resolve) => {
    let done = false;
    const handles: { remove(): Promise<void> }[] = [];
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      handles.forEach((h) => void h.remove());
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), ms);
    void plugin
      .addListener("loaded", (e) => {
        if (e.type === type) finish(true);
      })
      .then((h) => {
        handles.push(h);
        if (done) void h.remove();
        // Pode ter ficado pronto entre a primeira pergunta e o ouvinte.
        return plugin.isLoaded({ type });
      })
      .then((r) => {
        if (r?.loaded) finish(true);
      })
      .catch(() => {});
  });
}

/** Vídeo premiado pela mediação. */
export function mediationRewardedDriver(): AdDriver {
  return {
    async setup() {
      await init();
      return true;
    },
    async load() {
      if (await waitLoaded("rewarded")) return true;
      throw new AdUnavailable("load", "mediation", NOT_LOADED_IN_TIME);
    },
    onLoaded(fn) {
      // O SDK segue baixando depois que `load` desistiu de esperar: sem este ouvinte, o vídeo que
      // chega tarde ficaria guardado sem o botão aparecer até a próxima tentativa.
      void plugin
        .addListener("loaded", (e) => {
          if (e.type === "rewarded") fn();
        })
        .catch(() => {});
    },
    async show(): Promise<AdOutcome> {
      const r = await plugin.showRewarded();
      return r.earned
        ? { earned: true }
        : { earned: false, reason: r.reason ?? "closed_early" };
    },
  };
}

/** Vídeo de tela cheia pela mediação. */
export function mediationBreakDriver(): BreakDriver {
  return {
    async load() {
      if (await waitLoaded("interstitial")) return true;
      throw Object.assign(new Error("not_loaded_in_time"), {
        code: "mediation",
      });
    },
    async show() {
      const r = await plugin.showInterstitial();
      return r.shown
        ? { shown: true }
        : { shown: false, reason: r.reason ?? "show_failed" };
    },
  };
}
