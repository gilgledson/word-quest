/**
 * Dá para usar o login Google neste aparelho? (Leve: não baixa o Firebase.) Na web, sim — menos em
 * navegador embutido de app (Instagram, Facebook…), onde o Google recusa o login. No Android, só na
 * versão nativa que tem o plugin GoogleSignIn e com o client id configurado. No iPhone, com o plugin
 * SignIn, que também traz o login da Apple (só lá).
 */
import { Capacitor } from "@capacitor/core";
import { googleWebClientId } from "./firebaseConfig";
import { isIos } from "./ios";

export const isNativeApp = () => Capacitor.isNativePlatform();

/** Navegador embutido em outro app (o Google bloqueia OAuth nele: `disallowed_useragent`). */
export function inAppBrowser(ua = navigator.userAgent): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|TikTok|; wv\)/i.test(ua);
}

export function googleLoginAvailable(): boolean {
  if (!Capacitor.isNativePlatform()) return true;
  if (isIos()) return Capacitor.isPluginAvailable("SignIn");
  return Capacitor.isPluginAvailable("GoogleSignIn") && !!googleWebClientId;
}

/** "Continuar com a Apple": só no iPhone (a App Store exige ao lado do Google). */
export const appleLoginAvailable = () =>
  isIos() && Capacitor.isPluginAvailable("SignIn");
