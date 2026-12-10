/**
 * Atualização pela Play Store (In-App Updates, só no Android): quando a loja tem uma versão nativa
 * nova, o Google mostra a pergunta dele ("Atualizar?") e baixa em segundo plano, sem tirar o
 * jogador da partida. A instalação (que reabre o app) fica para a próxima abertura, quando o
 * download já terminou. Pergunta no máximo uma vez por dia.
 *
 * Diferente da atualização ao vivo (`liveUpdate.ts`), que troca só o código web: esta traz o app
 * nativo novo (SDKs, plugins), necessária para os pacotes ao vivo que exigem a versão nova.
 */
import { Capacitor } from "@capacitor/core";
import {
  AppUpdate,
  AppUpdateAvailability,
  FlexibleUpdateInstallStatus,
} from "@capawesome/capacitor-app-update";
import { track } from "./telemetry";

const ASKED_KEY = "wq-store-update-asked";

export const storeUpdateAvailable = () =>
  Capacitor.getPlatform() === "android" &&
  Capacitor.isPluginAvailable("AppUpdate");

/** Já perguntou hoje (dia em UTC)? Marca o dia ao perguntar. */
function askedToday(now: Date) {
  const day = now.toISOString().slice(0, 10);
  try {
    if (localStorage.getItem(ASKED_KEY) === day) return true;
    localStorage.setItem(ASKED_KEY, day);
  } catch {
    /* sem armazenamento: pergunta */
  }
  return false;
}

export async function checkStoreUpdate(now = new Date()) {
  if (!storeUpdateAvailable()) return;
  try {
    const info = await AppUpdate.getAppUpdateInfo();
    // Baixou numa abertura anterior: instala agora (o app reabre já atualizado).
    if (info.installStatus === FlexibleUpdateInstallStatus.DOWNLOADED) {
      track("store_update_install", { to: info.availableVersionCode ?? "" });
      await AppUpdate.completeFlexibleUpdate();
      return;
    }
    if (
      info.updateAvailability !== AppUpdateAvailability.UPDATE_AVAILABLE ||
      !info.flexibleUpdateAllowed ||
      askedToday(now)
    )
      return;
    track("store_update_shown", { to: info.availableVersionCode ?? "" });
    const r = await AppUpdate.startFlexibleUpdate();
    // 0 = aceitou (RESULT_OK); o download segue em segundo plano.
    track("store_update_result", { code: r.code });
  } catch {
    /* app fora da Play (teste, emulador) ou sem rede: nada a fazer */
  }
}
