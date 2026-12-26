/**
 * O login do Firebase deste app (um só, dividido por liga, duelo e conta).
 *
 * No iOS (`capacitor://localhost`) o `getAuth` comum não termina de iniciar: visto no simulador em
 * 26/12/2026, a liga ficava em "Carregando" para sempre, sem erro. Com `initializeAuth` e só o
 * armazenamento, funciona. Fica de fora o login por popup ou redirecionamento, que o app não usa.
 */
import { Capacitor } from "@capacitor/core";
import type { FirebaseApp } from "firebase/app";
import {
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from "firebase/auth";

let ios: Auth | undefined;

export function firebaseAuth(app: FirebaseApp): Auth {
  if (Capacitor.getPlatform() !== "ios") return getAuth(app);
  // Tem de ser a primeira chamada ao Auth: depois de um `getAuth`, o `initializeAuth` recusa.
  return (ios ??= initializeAuth(app, {
    persistence: indexedDBLocalPersistence,
  }));
}
