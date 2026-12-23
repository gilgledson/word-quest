/**
 * O que o SDK do PostHog precisa saber do jogo (versão, idioma, conta), montado no pacote principal
 * e entregue ao `posthogSdk.ts` (chunk sob demanda). Assim o chunk do SDK não importa nada do jogo
 * e o empacotador não precisa criar um chunk compartilhado na carga inicial.
 */
import { Capacitor } from "@capacitor/core";
import { usePlayer } from "../../stores/player";
import { lang } from "../../i18n";
import { bundleVersion } from "../liveUpdate";
import { nativeVersion } from "../nativeVersion";
import { setFlagSource } from "./flags";
import type { PosthogHost } from "./posthog";
import { analyticsPlatform } from "./privacy";

export function posthogHost(): PosthogHost {
  return {
    platform: analyticsPlatform(),
    buildVersion: bundleVersion(),
    native: Capacitor.isNativePlatform(),
    lang,
    appVersion: nativeVersion,
    accountUid: () => usePlayer.getState().player.account?.uid,
    onAccountChange: (cb) =>
      usePlayer.subscribe((s) => cb(s.player.account?.uid)),
    setFlagSource,
  };
}
