import { isGameDistribution, isPlayKovo, isPortal } from "./platform";
/**
 * Configuração do vídeo premiado (AdMob). Ligado depois que a conta AdMob foi aprovada e o app
 * verificado (app-ads.txt em wordquest.com.br). Para desligar, troque `enabled` para `false` e
 * publique uma atualização ao vivo (ou gere o build com `VITE_REWARDED_ADS=0`). `rewardedAndroid` é
 * o bloco premiado "moedas_video" do app WordQuest no AdMob. No desenvolvimento
 * (ou sem ID real) o jogo usa o bloco de teste do Google, que só mostra anúncios de teste.
 */
export const ADS_CONFIG = {
  /** Liga o vídeo premiado no app (botões na loja e no fim do duelo). */
  enabled: true,
  /** Bloco de anúncio premiado do Android (ca-app-pub-XXXX/YYYY). Vazio = bloco de teste. */
  rewardedAndroid: "ca-app-pub-9508887934280684/7804245389",
  /**
   * Vídeo de tela cheia a cada 3 partidas, sem limite prático por dia (ver game/adBreak). DESLIGADO em
   * 16/12/2026 para crescer a base de jogadores (rendia < US$ 1/semana): sem ele, a loja também esconde
   * o "Sem anúncios" e o benefício "Sem vídeos entre as partidas" do Plus. Para religar, troque para
   * `true` e publique uma atualização ao vivo. Os vídeos premiados seguem ligados (`enabled`).
   */
  interstitialEnabled: false,
  /** Bloco intersticial "video_apos_3_duelos" do app WordQuest no AdMob. Vazio = bloco de teste. */
  interstitialAndroid: "ca-app-pub-9508887934280684/4539534208",
};

/** Bloco premiado de teste oficial do Google (Android). */
export const TEST_REWARDED_ANDROID = "ca-app-pub-3940256099942544/5224354917";
/** Bloco intersticial de teste oficial do Google (Android). */
export const TEST_INTERSTITIAL_ANDROID =
  "ca-app-pub-3940256099942544/1033173712";

/** No navegador de desenvolvimento, `localStorage["wordquest.rewardedAds"] = "1"` liga para testar. */
export const DEV_FLAG_KEY = "wordquest.rewardedAds";

function devOverride() {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem(DEV_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

/** O vídeo premiado está ligado nesta versão. */
export function rewardedEnabled() {
  // Portal: só o vídeo do SDK do próprio portal. A GameDistribution (com o id do jogo) e o PlayKovo têm; nos outros,
  // nenhum botão de vídeo.
  if (isPortal())
    return (
      (isGameDistribution() && !!import.meta.env.VITE_PORTAL_GAME_ID) ||
      isPlayKovo()
    );
  const env = import.meta.env.VITE_REWARDED_ADS;
  if (env === "0") return false;
  return ADS_CONFIG.enabled || env === "1" || devOverride();
}

/** Bloco a pedir: o real só no build da loja com ID preenchido; no resto, o de teste. */
export function rewardedUnit() {
  const real =
    import.meta.env.VITE_ADMOB_REWARDED_ID || ADS_CONFIG.rewardedAndroid;
  const testing = import.meta.env.DEV || !real;
  return { adId: testing ? TEST_REWARDED_ANDROID : real, isTesting: testing };
}

/** O teste do vídeo de tela cheia está ligado (precisa do SDK, que o vídeo premiado inicia). */
export function interstitialEnabled() {
  // No PlayKovo o anúncio entre partidas é o do SDK deles (src/services/playkovo.ts).
  if (isPortal()) return false;
  return ADS_CONFIG.interstitialEnabled && rewardedEnabled();
}

/** Bloco intersticial: o real só no build da loja com ID preenchido; no resto, o de teste. */
export function interstitialUnit() {
  const real =
    import.meta.env.VITE_ADMOB_INTERSTITIAL_ID ||
    ADS_CONFIG.interstitialAndroid;
  const testing = import.meta.env.DEV || !real;
  return {
    adId: testing ? TEST_INTERSTITIAL_ANDROID : real,
    isTesting: testing,
  };
}
