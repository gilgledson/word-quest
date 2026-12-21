import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { startAppCheck } from "./appCheck";
import { Capacitor } from "@capacitor/core";
import { accountFlag } from "./featureFlags";
import { firebaseConfig, WEB_HOST } from "./firebaseConfig";
import { isSealedPortal } from "./platform";

/**
 * Na web, com o proxy de autenticação no ar (`flags.authProxy`), o login por redirecionamento usa o
 * próprio domínio: navegadores que bloqueiam armazenamento de terceiros (Safari, Firefox) não perdem
 * a volta. Sem a flag, vale o domínio do Firebase (o popup funciona igual).
 */
export function authDomain(): string {
  if (Capacitor.isNativePlatform()) return firebaseConfig.authDomain;
  try {
    if (location.hostname === WEB_HOST && accountFlag("authProxy"))
      return WEB_HOST;
  } catch {
    /* fora do navegador */
  }
  return firebaseConfig.authDomain;
}

/**
 * O app do Firebase desta página, criado uma vez só (o duelo ao vivo e o Analytics web o dividem).
 * O App Check é ligado junto, antes de qualquer login ou leitura do banco.
 */
export const firebaseApp = (): FirebaseApp => {
  // Playgama/GamePix: nada de servidor de fora (quem chama já trata a falha como "sem rede").
  if (isSealedPortal()) throw new Error("firebase-off-portal");
  const existing = getApps()[0];
  if (existing) return existing;
  const app = initializeApp({ ...firebaseConfig, authDomain: authDomain() });
  startAppCheck(app);
  return app;
};
