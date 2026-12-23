/**
 * O SDK do PostHog de fato — baixado só por `import()` (posthog.ts) depois que o jogo ficou pronto
 * e a coleta foi liberada.
 *
 * Usa o pacote "slim sem dependências externas" (`module.slim.no-external`) com só as extensões
 * de erros e de flags: o SDK NUNCA baixa script de fora (recorder, surveys, toolbar) — vale para o
 * app Android, para os iframes dos portais e para o site. Tudo que não foi pedido fica desligado:
 * autocapture, pageview/pageleave, heatmaps, cliques mortos, web vitals, gravação, pesquisas,
 * experimentos web, tours, conversas.
 *
 * Nomes das opções conferidos nos tipos do posthog-js 1.467.6 (@posthog/types).
 */
import { PostHog } from "posthog-js/dist/module.slim.no-external";
import {
  ErrorTrackingExtensions,
  FeatureFlagsExtensions,
} from "posthog-js/dist/extension-bundles";
import type { CaptureResult, Properties } from "@posthog/types";
import { POSTHOG_EVENTS, scrubText, type Props } from "./allowlist";
import { viewportContext } from "./layout";
import { applyIdentity, pseudonymOf } from "./identity";
import type { PosthogClient, PosthogHost } from "./posthog";
import type { PosthogConfig } from "./posthogConfig";

/** Eventos internos do SDK que podem passar (o resto, como `$pageview`, é barrado). */
function sdkEventAllowed(event: string, config: PosthogConfig) {
  if (POSTHOG_EVENTS.has(event)) return true;
  // `$identify` liga a conta; o `$set` automático da abertura (dados do navegador) não é preciso
  // e custaria um evento por sessão.
  if (event === "$identify") return true;
  if (event === "$exception") return config.errorTracking;
  if (event === "$feature_flag_called" || event === "$experiment_exposure")
    return config.featureFlags;
  if (/^survey (shown|sent|dismissed)$/.test(event)) return config.surveys;
  return false;
}

/**
 * Varredura de toda propriedade que o SDK põe sozinho (`$current_url`, `$referrer`, `$initial_*`,
 * `$session_entry_*`, `$set`/`$set_once` do identify…), e não só de uma lista fixa:
 * - endereço (qualquer valor http/https) vira só a origem: o caminho e a query podem ter código de
 *   sala, chave de partida, e-mail ou parâmetro de campanha;
 * - `*pathname*` some;
 * - e-mail em qualquer texto vira `[email]`.
 */
const EMAIL_ANY = /[^\s@"']+@[^\s@"']+\.[^\s@"']+/g;
function originOnly(value: string) {
  try {
    return new URL(value).origin;
  } catch {
    return undefined;
  }
}
function cleanUrls(props: Properties | undefined) {
  if (!props) return;
  for (const [k, v] of Object.entries(props)) {
    if (/pathname/i.test(k)) {
      delete props[k];
      continue;
    }
    if (typeof v !== "string") continue;
    if (/^https?:\/\//i.test(v)) props[k] = originOnly(v);
    else if (EMAIL_ANY.test(v)) props[k] = v.replace(EMAIL_ANY, "[email]");
    EMAIL_ANY.lastIndex = 0;
  }
}
const noQuery = (v: unknown) =>
  typeof v === "string" ? v.replace(/[?#].*$/, "") : v;
/** Mensagens e arquivos da pilha do erro sem e-mail, token nem query string. */
function cleanException(props: Properties) {
  const list = props.$exception_list;
  if (!Array.isArray(list)) return;
  for (const item of list as Record<string, unknown>[]) {
    if (typeof item.value === "string") item.value = scrubText(item.value, 200);
    if (typeof item.type === "string") item.type = scrubText(item.type, 80);
    const frames = (item.stacktrace as { frames?: Record<string, unknown>[] })
      ?.frames;
    for (const f of frames ?? []) {
      f.filename = noQuery(f.filename);
      f.abs_path = noQuery(f.abs_path);
    }
  }
}

export function beforeSend(config: PosthogConfig) {
  return (cr: CaptureResult): CaptureResult | null => {
    if (!sdkEventAllowed(cr.event, config)) return null;
    cleanUrls(cr.properties);
    cleanUrls(cr.$set);
    cleanUrls(cr.$set_once);
    if (cr.event === "$exception") {
      cleanException(cr.properties);
      for (const [k, v] of Object.entries(cr.properties))
        if (k.startsWith("$exception_") && typeof v === "string")
          cr.properties[k] = scrubText(v, 200);
    }
    return cr;
  };
}

export function posthogOptions(config: PosthogConfig) {
  return {
    api_host: config.host,
    ui_host: config.uiHost,
    defaults: "2026-08-30" as const,
    extensionClasses: {
      ...ErrorTrackingExtensions,
      ...FeatureFlagsExtensions,
    },
    // Nada de script de fora (portais e WebView).
    disable_external_dependency_loading: true,
    // Só eventos explícitos do jogo.
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: false,
    rageclick: false,
    // Erros: capturados pelo jogo (telemetry.ts), com limite e limpeza; o SDK não instala os seus.
    capture_exceptions: false,
    // Recursos preparados, desligados até aprovação.
    disable_session_recording: true,
    disable_surveys: !config.surveys,
    disable_web_experiments: true,
    disable_product_tours: true,
    disable_conversations: true,
    advanced_disable_feature_flags: !config.featureFlags,
    advanced_disable_feature_flags_on_first_load: !config.featureFlags,
    feature_flag_request_timeout_ms: 1500,
    // Identidade e armazenamento: localStorage do jogo (iframes bloqueiam cookie de terceiros).
    person_profiles: "identified_only" as const,
    // O app Android roda em https://localhost: com o padrão do SDK, todo jogador do app viraria
    // "usuário interno/de teste" (perfil de pessoa criado e sumiria com o filtro de teste ligado).
    internal_or_test_user_hostname: null,
    persistence: "localStorage" as const,
    save_referrer: false,
    save_campaign_params: false,
    mask_all_text: true,
    mask_all_element_attributes: true,
    mask_personal_data_properties: true,
    disableDeviceModel: true,
    before_send: beforeSend(config),
  };
}

export async function startPosthogClient(
  config: PosthogConfig,
  host: PosthogHost,
): Promise<PosthogClient | undefined> {
  // Sem nome de instância: `init` com nome cria OUTRA instância e devolve ela (a original ficaria
  // vazia e os eventos sumiriam). Usa sempre a que `init` devolve.
  const ph = new PostHog().init(config.token, posthogOptions(config));
  if (!ph) return undefined;
  // Versão da loja: lida antes de soltar a fila (senão os eventos do carregamento saem com "?").
  // Espera no máximo 1,5 s; se chegar depois, vale a partir dali.
  const appVersion = host.appVersion().catch(() => undefined);
  const early = await Promise.race([
    appVersion,
    new Promise<undefined>((r) => window.setTimeout(r, 1500)),
  ]);
  ph.register({
    platform: host.platform,
    build_version: host.buildVersion,
    app_version: early ?? (host.native ? "?" : "web"),
    language: host.lang(),
    ...viewportContext(),
  });
  if (!early)
    void appVersion.then((v) => {
      if (v) ph.register({ app_version: v });
    });
  // Tamanho/orientação mudam (girar o celular, redimensionar a janela do portal).
  let resizeTimer: number | undefined;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => ph.register(viewportContext()), 500);
  });

  // Identidade: a conta Google ligada (pseudônimo); sair ou trocar zera antes do próximo evento.
  let lastUid = host.accountUid();
  let identityChain = pseudonymOf(lastUid ?? "").then((id) => {
    applyIdentity(ph, lastUid ? id : undefined);
  });
  host.onAccountChange((uid) => {
    if (uid === lastUid) return;
    lastUid = uid;
    // Sair da conta: zera já (antes de o jogo recarregar), sem esperar o hash.
    if (!uid) {
      applyIdentity(ph, undefined);
      return;
    }
    identityChain = identityChain
      .then(() => pseudonymOf(uid))
      .then((id) => {
        if (lastUid === uid) applyIdentity(ph, id);
      });
  });
  await identityChain.catch(() => {});

  if (config.featureFlags)
    host.setFlagSource({
      ready: (cb) => ph.onFeatureFlags(() => cb()),
      value: (key) => ph.getFeatureFlag(key, { send_event: false }),
      exposure: (key) => void ph.getFeatureFlag(key),
    });

  return {
    capture: (name, props: Props, timestamp) =>
      void ph.capture(name, props, timestamp ? { timestamp } : undefined),
    // Erros da fila (antes do início) saem com a hora do envio; a origem vai em `source`.
    captureException: (error, props) => {
      if (config.errorTracking) ph.captureException(error, props);
    },
    setScreen: (screen) => ph.register({ screen }),
    optOut: () => ph.opt_out_capturing(),
  };
}
