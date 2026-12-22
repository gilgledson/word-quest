/**
 * Controle central de privacidade: decide, num lugar só, quais ferramentas de medição podem rodar
 * em cada build e com qual base de coleta (docs/posthog/README.md, "Privacidade").
 *
 * - Portais fechados (Playgama, GamePix, Y8): nenhuma medição de fora — GA4, Clarity,
 *   GameAnalytics e PostHog desligados. Só a telemetria do próprio SDK da Playgama, na Playgama.
 * - GA4 e Clarity: mantêm exatamente a regra de antes (o GA4 no app Android, no site publicado e
 *   nos portais abertos; o Clarity só no app Android com o plugin).
 * - PostHog: NÃO herda a regra do GA4. Fica desligado enquanto a regra de coleta não for definida
 *   (`VITE_POSTHOG_COLLECTION_RULE`), além de exigir token, plataforma liberada e a chave remota.
 * - GameAnalytics: ainda não integrado; a regra já fica aqui para quando for.
 *
 * Nenhuma decisão aqui mostra janela ao jogador: o consentimento, quando a regra pedir, é gravado
 * por `setAnalyticsConsent` (uma tela de configurações ou um aviso não bloqueante, a definir).
 */
import { Capacitor } from "@capacitor/core";
import { contentFlags } from "../../content/content";
import { isPortal, isSealedPortal, platform } from "../platform";
import {
  readPosthogConfig,
  posthogConfigProblem,
  type PosthogConfig,
} from "./posthogConfig";

export type AnalyticsProvider =
  "ga4" | "clarity" | "playgamaTelemetry" | "gameanalytics" | "posthog";

/** Plataforma como aparece na medição: `android` ou o destino do build web. */
export function analyticsPlatform(): string {
  return Capacitor.isNativePlatform() ? Capacitor.getPlatform() : platform();
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const hostname = () =>
  typeof location === "undefined" ? "" : location.hostname;

/**
 * Versão web publicada (jogar.wordquest.com.br) ou portal aberto (CrazyGames, GameDistribution,
 * GameMonetize) fora de localhost. É a regra que o GA4 web sempre usou.
 */
export function publishedWeb(host = hostname()): boolean {
  if (Capacitor.isNativePlatform()) return false;
  return (
    /(^|\.)wordquest\.com\.br$/.test(host) ||
    (isPortal() && !isSealedPortal() && !LOCAL_HOST.test(host))
  );
}

// ---------------------------------------------------------------------------------------------
// Consentimento do jogador (só vale quando a regra do PostHog for "opt_in" ou "notice").

export type Consent = "granted" | "denied" | "unknown";
export const CONSENT_KEY = "wq-analytics-consent";
const listeners = new Set<(c: Consent) => void>();

export function analyticsConsent(): Consent {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : "unknown";
  } catch {
    return "unknown";
  }
}

/** Grava a escolha do jogador e avisa quem mede (o PostHog para ou começa na hora). */
export function setAnalyticsConsent(consent: Exclude<Consent, "unknown">) {
  try {
    localStorage.setItem(CONSENT_KEY, consent);
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  for (const fn of listeners) fn(consent);
}

export function onConsentChange(fn: (c: Consent) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------------------------------------------------------------------------------------------

export type PosthogDecision =
  { on: true; config: PosthogConfig } | { on: false; reason: string };

/**
 * Pode ligar o PostHog agora? A ordem dos motivos importa para o diagnóstico (o primeiro que
 * bloqueia é o informado). `env` e `host` existem para os testes.
 */
export function posthogDecision(
  env: ImportMetaEnv = import.meta.env,
  host = hostname(),
): PosthogDecision {
  if (isSealedPortal()) return { on: false, reason: "sealed_portal" };
  const config = readPosthogConfig(env);
  const problem = posthogConfigProblem(config);
  if (problem) return { on: false, reason: problem };
  if (!config.platforms.has(analyticsPlatform()))
    return { on: false, reason: "platform_not_allowed" };
  const native = Capacitor.isNativePlatform();
  const hostOk =
    native || (LOCAL_HOST.test(host) ? config.allowLocal : publishedWeb(host));
  if (!hostOk) return { on: false, reason: "host_not_allowed" };
  if (contentFlags().posthog === false)
    return { on: false, reason: "remote_kill_switch" };
  const consent = analyticsConsent();
  if (config.rule === "undefined")
    return { on: false, reason: "collection_rule_undefined" };
  if (config.rule === "opt_in" && consent !== "granted")
    return { on: false, reason: "no_consent" };
  if (consent === "denied") return { on: false, reason: "consent_denied" };
  return { on: true, config };
}

/** Pode esta ferramenta rodar neste build? (GA4 e Clarity seguem a regra que já tinham.) */
export function providerAllowed(provider: AnalyticsProvider): boolean {
  switch (provider) {
    case "playgamaTelemetry":
      return platform() === "playgama";
    case "ga4":
      return Capacitor.isNativePlatform() || publishedWeb();
    case "clarity":
      return Capacitor.getPlatform() === "android" && !isSealedPortal();
    case "gameanalytics":
      // Não integrado ainda: nunca nos portais fechados; o resto decide a integração.
      return !isSealedPortal();
    case "posthog":
      return posthogDecision().on;
  }
}
