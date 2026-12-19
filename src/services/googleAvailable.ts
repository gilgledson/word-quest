/**
 * Dá para usar o login Google neste aparelho? (Leve: não baixa o Firebase.) Na web, sim — menos em
 * navegador embutido de app (Instagram, Facebook…), onde o Google recusa o login. No Android, só na
 * versão nativa que tem o plugin GoogleSignIn e com o client id configurado.
 */
import { Capacitor } from "@capacitor/core";
import { googleWebClientId } from "./firebaseConfig";

export const isNativeApp = () => Capacitor.isNativePlatform();

/** Navegador embutido em outro app (o Google bloqueia OAuth nele: `disallowed_useragent`). */
export function inAppBrowser(ua = navigator.userAgent): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|TikTok|; wv\)/i.test(ua);
}

export function googleLoginAvailable(): boolean {
  if (!Capacitor.isNativePlatform()) return true;
  return Capacitor.isPluginAvailable("GoogleSignIn") && !!googleWebClientId;
}
