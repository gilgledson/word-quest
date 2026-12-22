/// <reference types="vite/client" />
/** Versão do pacote web em uso ("builtin" = o que veio dentro do APK). */
declare const __BUNDLE_VERSION__: string;
/** Quando o build foi gerado (AAAAMMDD-HHMM, UTC). */
declare const __BUILD_STAMP__: string;
interface ImportMetaEnv {
  /** Token de depuração do App Check (só no `.env.local`; ver `src/services/appCheck.ts`). */
  readonly VITE_APPCHECK_DEBUG_TOKEN?: string;
  readonly VITE_ONLY_BUNDLED_CONTENT?: string;
  /** "1": as fases em português ficam fora do pacote principal (src/data/pt), como es/en. */
  readonly VITE_LAZY_PT?: string;
  /** "1" liga o vídeo premiado no build, "0" desliga (ver `src/services/adsConfig.ts`). */
  readonly VITE_REWARDED_ADS?: string;
  /** Destino do build da web: `crazygames`, `gamedistribution`, `gamemonetize`, `playgama`, `gamepix` ou `y8` (`platform.ts`). */
  readonly VITE_PLATFORM?: string;
  /** Y8: App ID e Game ID do jogo (Developer Portal → SDK Initialization; `.env.y8`). */
  readonly VITE_Y8_APP_ID?: string;
  readonly VITE_Y8_GAME_ID?: string;
  /** Id do jogo no painel do portal (`.env.gamedistribution`, `.env.gamemonetize`). */
  readonly VITE_PORTAL_GAME_ID?: string;
  readonly VITE_TEMA_IA_DEMO?: string;
  /** Bloco de anúncio premiado do AdMob (Android) para o build da loja. */
  readonly VITE_ADMOB_REWARDED_ID?: string;
  readonly VITE_ADMOB_INTERSTITIAL_ID?: string;
}
