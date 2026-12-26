/// <reference types="vite/client" />
/** Versão do pacote web em uso ("builtin" = o que veio dentro do APK). */
declare const __BUNDLE_VERSION__: string;
/** Quando o build foi gerado (AAAAMMDD-HHMM, UTC). */
declare const __BUILD_STAMP__: string;
interface ImportMetaEnv {
  /** Token de depuração do App Check (só no `.env.local`; ver `src/services/appCheck.ts`). */
  readonly VITE_APPCHECK_DEBUG_TOKEN?: string;
  readonly VITE_ONLY_BUNDLED_CONTENT?: string;
  /** Humores dos rostos que o pacote leva, ex. "neutral,happy" (PlayKovo: limite de arquivos). */
  readonly VITE_FACE_MOODS?: string;
  /** "1": as fases em português ficam fora do pacote principal (src/data/pt), como es/en. */
  readonly VITE_LAZY_PT?: string;
  /** "1" liga o vídeo premiado no build, "0" desliga (ver `src/services/adsConfig.ts`). */
  readonly VITE_REWARDED_ADS?: string;
  /** Destino do build da web: `crazygames`, `gamedistribution`, `gamemonetize`, `playgama`, `gamepix`, `y8`, `playkovo` ou `minijuegos` (`platform.ts`). */
  readonly VITE_PLATFORM?: string;
  /** Y8: App ID e Game ID do jogo (Developer Portal → SDK Initialization; `.env.y8`). */
  readonly VITE_Y8_APP_ID?: string;
  readonly VITE_Y8_GAME_ID?: string;
  /** Minijuegos: endereço do anúncio (adTagURL) que eles entregam; vazio = sem anúncio (`.env.minijuegos`). */
  readonly VITE_MINIJUEGOS_AD_TAG?: string;
  /** Id do jogo no painel do portal (`.env.gamedistribution`, `.env.gamemonetize`). */
  readonly VITE_PORTAL_GAME_ID?: string;
  readonly VITE_TEMA_IA_DEMO?: string;
  /** Bloco de anúncio premiado do AdMob (Android) para o build da loja. */
  readonly VITE_ADMOB_REWARDED_ID?: string;
  readonly VITE_ADMOB_INTERSTITIAL_ID?: string;
  /** PostHog (src/services/analytics/posthogConfig.ts; docs/posthog/README.md). Desligado sem "1". */
  readonly VITE_POSTHOG_ENABLED?: string;
  /** Token PÚBLICO do projeto (phc_...). Nunca uma chave pessoal (phx_...). */
  readonly VITE_POSTHOG_PROJECT_TOKEN?: string;
  /** Padrão: https://eu.i.posthog.com (PostHog Cloud EU). */
  readonly VITE_POSTHOG_HOST?: string;
  /** Regra de coleta: "undefined" (padrão: não coleta), "notice" ou "opt_in" (privacy.ts). */
  readonly VITE_POSTHOG_COLLECTION_RULE?: string;
  /** Plataformas liberadas, separadas por vírgula (padrão: android,web). */
  readonly VITE_POSTHOG_PLATFORMS?: string;
  readonly VITE_POSTHOG_ERROR_TRACKING_ENABLED?: string;
  readonly VITE_POSTHOG_FEATURE_FLAGS_ENABLED?: string;
  readonly VITE_POSTHOG_REPLAY_ENABLED?: string;
  readonly VITE_POSTHOG_SURVEYS_ENABLED?: string;
  /** Só em build de teste: aceita localhost (Playwright com mock da rede). */
  readonly VITE_POSTHOG_ALLOW_LOCAL?: string;
}
