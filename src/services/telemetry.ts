/**
 * Medição de uso (Firebase Analytics) e relatório de falhas (Crashlytics), só no app Android. No
 * navegador nada é chamado. Os eventos são poucos e sem dado pessoal: dizem o que aconteceu no jogo
 * (tela aberta, partida iniciada ou terminada), nunca quem é o jogador nem o que ele digitou.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { isPortal, isSealedPortal } from "./platform";
import { sendPlaygamaEvents } from "./playgamaEvents";
import { ONBOARDING_EVENTS, ONBOARDING_VERSION } from "../game/funnel";
import { consumeLangChange, deviceLanguage, lang, langOrigin } from "../i18n";
import { clarityEvent, clarityScreen } from "./clarity";

type Params = Record<string, string | number | boolean>;
interface TelemetryPlugin {
  logEvent(options: { name: string; params?: Params }): Promise<void>;
  recordError(options: { message: string; stack?: string }): Promise<void>;
  setContext(options: { key: string; value: string }): Promise<void>;
  /** Só nas versões da loja a partir da 5.8; nas anteriores a chamada falha e é ignorada. */
  setUserProperty(options: { name: string; value: string }): Promise<void>;
}
const Telemetry = registerPlugin<TelemetryPlugin>("Telemetry");
const native = () => Capacitor.isNativePlatform();
/**
 * Versão web publicada (jogar.wordquest.com.br) ou o build do portal CrazyGames (num endereço deles):
 * mede também; localhost e testes, nunca.
 */
const publishedWeb = () =>
  !native() &&
  typeof location !== "undefined" &&
  (/(^|\.)wordquest\.com\.br$/.test(location.hostname) ||
    (isPortal() &&
      // Playgama e GamePix não aceitam análise externa (GA4): lá só o que o SDK deles mede.
      !isSealedPortal() &&
      !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)));
type Logger = ((name: string, params: Params) => void) & {
  setUser?: (props: Record<string, string>) => void;
};
let web: Promise<Logger | undefined> | undefined;
const webLogger = () =>
  (web ??= import("./webAnalytics")
    .then((m) => m.startWebAnalytics())
    .catch(() => undefined));

/** Eventos que também viram marco no Clarity (etapas dos funis da primeira experiência). */
const CLARITY_EVENTS = new Set([
  "book_first_discovery",
  "book_onboarding_shown",
  "first_autostart",
  "first_home_shown",
  "first_home_play",
  "first_move",
  "first_word",
  "first_rival_turn",
  "first_duel_end",
  "first_duel_quit",
  "level_quit",
  "tutorial_clue_ok",
  "tutorial_letter",
  "tutorial_word_done",
  "tutorial_skipped",
  "tutorial_complete",
  // Aviso de moedas da Dica (toques de raiva no Clarity, 17/12/2026).
  "hint_no_coins",
  "hint_no_coins_video",
  "hint_no_coins_close",
  "hint_no_coins_novideo",
  "hint_free_novideo",
  // Funil de compra: a janela da Play não aparece na gravação, então estes marcos dizem onde filtrar.
  "coins_packs_open",
  "coins_purchase_start",
  "coins_purchase_cancel",
  "coins_purchase_fail",
  "coins_purchased",
  "starter_offer_shown",
  "plus_paywall_shown",
  "plus_purchase_start",
  "plus_purchase_cancel",
  "plus_purchase_fail",
  "plus_purchased",
  "noads_purchased",
]);

/**
 * Parâmetros usados como dimensão personalizada no GA4 que o jogo envia como número. No app Android,
 * dimensão com valor numérico chega "(not set)" nos relatórios (19/12/2026: "Número da fase" vazio em
 * ~9.300 eventos desde 26/11), então estes vão como texto. Métricas personalizadas (coins, wait_s,
 * score...) continuam numéricas, para poderem ser somadas.
 */
export const DIMENSION_PARAMS = new Set([
  "level_number",
  "stars",
  "size",
  "has_video",
  "cost",
]);

/**
 * Converte para texto os parâmetros de dimensão que vierem como número e todo sim/não (boolean): no
 * Android o plugin manda boolean como número 1/0, e dimensão do GA4 com número fica "(not set)"
 * (ex.: `granted` de push_permission/reminder_permission, 19/12/2026).
 */
export function dimensionsAsText(params: Params): Params {
  const out: Params = { ...params };
  for (const key of DIMENSION_PARAMS)
    if (typeof out[key] === "number") out[key] = String(out[key]);
  for (const [key, value] of Object.entries(out))
    if (typeof value === "boolean") out[key] = String(value);
  return out;
}

/**
 * Registra um evento do jogo. Falha de rede ou de plugin nunca chega ao jogador. Todo evento leva o
 * idioma do jogo (`lang`: pt ou en), para comparar o funil de cada público.
 */
export function track(name: string, eventParams: Params = {}) {
  if (CLARITY_EVENTS.has(name)) clarityEvent(name);
  // Playgama: só o funil principal, pela telemetria do SDK deles (os números continuam números).
  sendPlaygamaEvents(name, eventParams);
  const params: Params = {
    ...dimensionsAsText(eventParams),
    lang: lang(),
    ...(ONBOARDING_EVENTS.has(name)
      ? { tutorial_version: ONBOARDING_VERSION }
      : {}),
  };
  if (native()) {
    void Telemetry.logEvent({ name, params }).catch(() => {});
    return;
  }
  if (publishedWeb())
    void webLogger().then((log) => {
      try {
        log?.(name, params);
      } catch {
        /* Medição é opcional. */
      }
    });
}

/** Propriedade de usuário no Analytics (ex.: `lang`), para filtrar públicos em qualquer relatório. */
export function setUserProperty(name: string, value: string) {
  if (native()) {
    void Telemetry.setUserProperty({ name, value }).catch(() => {});
    return;
  }
  if (publishedWeb())
    void webLogger().then((log) => {
      try {
        log?.setUser?.({ [name]: value });
      } catch {
        /* Medição é opcional. */
      }
    });
}

/**
 * Idioma na abertura do app: vira propriedade de usuário e gera um evento quando muda.
 * - `language_changed` (from, to): o jogador trocou nas Configurações (medido na abertura seguinte);
 * - `language_detected` (device_lang): primeira abertura com idioma, escolhido pelo aparelho.
 */
export function trackLanguage() {
  const l = lang();
  setUserProperty("lang", l);
  const from = consumeLangChange();
  if (from) track("language_changed", { from, to: l });
  else if (langOrigin() === "device")
    track("language_detected", { device_lang: deviceLanguage() });
}

/** Nome da tela a partir da rota, sem o que identifica a partida (código da sala, número da grade). */
export function screenOf(pathname: string) {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/map")) return "mapa";
  if (pathname === "/casual") return "casual";
  if (pathname === "/daily") return "diario";
  if (pathname === "/profile") return "perfil";
  if (pathname === "/credits") return "creditos";
  if (pathname === "/loja") return "loja";
  if (pathname === "/liga") return "liga";
  if (pathname === "/torre") return "torre";
  if (pathname === "/livro") return "livro";
  if (pathname.startsWith("/livro/")) return "livro_colecao";
  if (pathname === "/online") return "online_lobby";
  if (pathname === "/online/nova") return "online_configurar";
  if (pathname.startsWith("/online/")) return "partida_online";
  if (pathname === "/play/daily") return "partida_diario";
  if (pathname.startsWith("/play/casual-")) return "partida_casual";
  if (pathname.startsWith("/play/torre-")) return "partida_torre";
  if (pathname.startsWith("/play/")) return "partida_aventura";
  if (pathname.startsWith("/construtor")) return builderScreen(pathname);
  return "outra";
}
/** Telas do Construtor de Palavras, sem código de sala nem fase. */
function builderScreen(pathname: string) {
  if (pathname === "/construtor" || pathname === "/construtor/")
    return "construtor";
  if (pathname === "/construtor/online/buscar") return "construtor_busca";
  if (pathname.startsWith("/construtor/online/"))
    return "partida_construtor_online";
  let key = pathname.slice("/construtor/".length);
  try {
    key = decodeURIComponent(key);
  } catch {
    // chave malformada: vale como partida comum
  }
  if (key === "tutorial") return "construtor_tutorial";
  if (key.startsWith("adv:")) return "partida_construtor_aventura";
  // busca sem oponente vira partida contra o robô (OnlineBuilder, chave `bot:<sala>`)
  if (key.startsWith("bot:")) return "partida_construtor_bot";
  return "partida_construtor";
}
/**
 * O app terminou de carregar e mostrou a primeira tela. Comparado com `first_open` e
 * `session_start`, diz quantas aberturas morrem no carregamento e quanto ele demora.
 */
export function trackAppReady(bundle: string) {
  track("app_ready", {
    load_ms: Math.round(performance.now()),
    bundle,
  });
  // Versão ao vivo do jogo em todos os relatórios (a do Analytics é só a do app instalado).
  setUserProperty("bundle", bundle.slice(0, 36));
  trackWebView();
}

/**
 * Versão principal do Chrome que roda o jogo, lida do user agent (só o número, ex. "137"; "?" se
 * não der para ler). No app é a do Android System WebView, que pode ficar velha em celulares sem
 * atualização; o pacote mira Chrome 90+ (vite.config.ts). Só no app: na web o Analytics já mede o
 * navegador.
 */
export function webViewMajor(ua = navigator.userAgent): string {
  const m = /Chrome\/(\d+)\./.exec(ua);
  return m ? m[1]! : "?";
}
export function trackWebView() {
  if (!native()) return;
  const major = webViewMajor();
  setUserProperty("webview", major);
  void Telemetry.setContext({ key: "webview", value: major }).catch(() => {});
}
/** Tela aberta: vira `screen_view` no Analytics e contexto do próximo relatório de falha. */
export function trackScreen(pathname: string) {
  const name = screenOf(pathname);
  track("screen_view", { screen_name: name, screen_class: "WordQuest" });
  clarityScreen(name);
  if (!native()) return;
  void Telemetry.setContext({ key: "tela", value: name }).catch(() => {});
}

/** Tamanho máximo do texto de erro enviado (o Crashlytics corta entradas longas). */
const ERROR_MAX = 1500;
/** Envia ao Crashlytics um erro de JavaScript que o jogo capturou. */
export function reportError(error: unknown) {
  if (!native()) return;
  const e = error instanceof Error ? error : new Error(String(error));
  void Telemetry.recordError({
    message: `${e.name}: ${e.message}`.slice(0, 300),
    stack: (e.stack ?? "").slice(0, ERROR_MAX),
  }).catch(() => {});
}
/** Passa a relatar os erros que escapam do React: exceções soltas e promessas rejeitadas. */
export function installErrorReporting() {
  if (!native()) return;
  void Telemetry.setContext({ key: "idioma", value: lang() }).catch(() => {});
  window.addEventListener("error", (event) =>
    reportError(event.error ?? event.message),
  );
  window.addEventListener("unhandledrejection", (event) =>
    reportError(event.reason),
  );
}
