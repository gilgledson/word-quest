import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";

let cached: Promise<string | undefined> | undefined;

/**
 * Versão da loja instalada ("7.4"); no navegador (ou sem resposta), `undefined`. No servidor de
 * desenvolvimento, `localStorage["wq-dev-native"]` finge uma versão (para ver o convite de atualizar).
 */
export function nativeVersion(): Promise<string | undefined> {
  if (!Capacitor.isNativePlatform()) {
    const fake = import.meta.env.DEV
      ? (globalThis.localStorage?.getItem("wq-dev-native") ?? undefined)
      : undefined;
    return Promise.resolve(fake);
  }
  cached ??= CapacitorUpdater.current().then(
    (r) => r.native || undefined,
    () => undefined,
  );
  return cached;
}

/** Esquece a versão lida (testes). */
export function resetNativeVersion() {
  cached = undefined;
}
