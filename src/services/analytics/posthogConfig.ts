/**
 * Configuração do PostHog lida do build (variáveis `VITE_POSTHOG_*`, ver `.env.example`).
 *
 * Só o token PÚBLICO de projeto (`phc_...`) pode estar aqui: ele vai dentro do jogo e qualquer um o
 * vê, como o ID do GA4. Chaves pessoais/administrativas (`phx_...`) dão acesso de leitura e
 * escrita à conta e nunca entram no frontend: se aparecer uma, o PostHog fica desligado.
 */
export type CollectionRule = "undefined" | "notice" | "opt_in";

export interface PosthogConfig {
  enabled: boolean;
  token: string;
  host: string;
  /** Endereço do painel (links das gravações e da toolbar). */
  uiHost: string;
  rule: CollectionRule;
  platforms: Set<string>;
  errorTracking: boolean;
  featureFlags: boolean;
  replay: boolean;
  surveys: boolean;
  allowLocal: boolean;
}

export const DEFAULT_HOST = "https://eu.i.posthog.com";
const DEFAULT_PLATFORMS = "android,web";
/** Hosts oficiais aceitos (EU e US). Um proxy próprio entra aqui quando existir. */
const HOSTS: Record<string, string> = {
  "https://eu.i.posthog.com": "https://eu.posthog.com",
  "https://us.i.posthog.com": "https://us.posthog.com",
};

const on = (v: string | undefined) => v === "1" || v === "true";

export function readPosthogConfig(env: ImportMetaEnv): PosthogConfig {
  const host = (env.VITE_POSTHOG_HOST?.trim() || DEFAULT_HOST).replace(
    /\/+$/,
    "",
  );
  const rule = env.VITE_POSTHOG_COLLECTION_RULE?.trim();
  return {
    enabled: on(env.VITE_POSTHOG_ENABLED),
    token: env.VITE_POSTHOG_PROJECT_TOKEN?.trim() ?? "",
    host,
    uiHost: HOSTS[host] ?? "",
    rule: rule === "notice" || rule === "opt_in" ? rule : "undefined",
    platforms: new Set(
      (env.VITE_POSTHOG_PLATFORMS ?? DEFAULT_PLATFORMS)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
    errorTracking: on(env.VITE_POSTHOG_ERROR_TRACKING_ENABLED),
    featureFlags: on(env.VITE_POSTHOG_FEATURE_FLAGS_ENABLED),
    replay: on(env.VITE_POSTHOG_REPLAY_ENABLED),
    surveys: on(env.VITE_POSTHOG_SURVEYS_ENABLED),
    allowLocal: on(env.VITE_POSTHOG_ALLOW_LOCAL),
  };
}

/** Motivo para NÃO ligar com esta configuração (ou `undefined` se ela é válida). */
export function posthogConfigProblem(c: PosthogConfig): string | undefined {
  if (!c.enabled) return "disabled";
  if (!c.token) return "missing_token";
  if (/^phx_/.test(c.token)) return "private_key_in_frontend";
  if (!/^phc_[A-Za-z0-9_-]{20,}$/.test(c.token)) return "invalid_token";
  if (!HOSTS[c.host]) return "invalid_host";
  return undefined;
}
