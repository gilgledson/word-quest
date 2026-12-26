/**
 * Notificações do duelo por turnos ("Fulano jogou! É sua vez"). Só no app: Android a
 * partir da versão 6.0 (com o plugin de push) e iPhone (o AppDelegate troca o token da Apple pelo
 * do Firebase); nas versões antigas e na web nada acontece. As mensagens saem
 * das Cloud Functions (functions/index.js) para o token que este aparelho grava em `push/<uid>`.
 *
 * A permissão é pedida na hora em que faz sentido (o jogador entrou num duelo por turnos, desafiou
 * alguém, pediu ou aceitou uma amizade, ou tocou em "Ativar avisos" no sino), não ao abrir o jogo. Com ela já dada, o token é regravado a cada abertura (ele muda de vez em quando).
 */
import { Capacitor } from "@capacitor/core";
import { serverLang } from "../i18n";
import { onlineText as T } from "../i18n/online";
import { onlineBackend } from "./online";
import { track } from "./telemetry";

export const pushSupported = () =>
  Capacitor.isNativePlatform() &&
  Capacitor.isPluginAvailable("PushNotifications");

const plugin = () => import("@capacitor/push-notifications");

/** Situação da permissão de avisos neste aparelho. */
export type PushState = "granted" | "prompt" | "denied" | "unsupported";
export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  try {
    const { PushNotifications } = await plugin();
    const perm = await PushNotifications.checkPermissions();
    return perm.receive === "granted"
      ? "granted"
      : perm.receive.startsWith("prompt")
        ? "prompt"
        : "denied";
  } catch {
    return "unsupported";
  }
}
let registered: Promise<void> | undefined;
/** O token deste aparelho já foi registrado nesta abertura (os ouvintes do plugin já existem). */
let live = false;

/**
 * Liga os avisos do duelo neste aparelho: com `ask`, pede a permissão se ainda não foi decidida;
 * sem ela, só renova o token de quem já deu a permissão. Uma vez por abertura do jogo.
 */
export function enableDuelPush({
  ask,
  from,
}: {
  ask: boolean;
  /** Onde o pedido aconteceu (medição): criar, entrar, busca, construtor... */
  from?: string;
}) {
  if (!pushSupported()) return Promise.resolve();
  if (registered) return registered;
  const run = (async () => {
    const { PushNotifications } = await plugin();
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive.startsWith("prompt")) {
      if (!ask) throw new Error("sem permissão ainda");
      const where: Record<string, string> = from ? { from } : {};
      track("push_permission_asked", where);
      perm = await PushNotifications.requestPermissions();
      track("push_permission", {
        granted: perm.receive === "granted",
        ...where,
      });
    }
    if (perm.receive !== "granted") return;
    await PushNotifications.createChannel({
      id: "duelo",
      name: T.pushChannel,
      description: T.pushChannelText,
      importance: 4,
    }).catch(() => {});
    await PushNotifications.addListener("registration", ({ value }) => {
      void onlineBackend()
        .then((b) => b.savePushToken(value, serverLang()))
        .catch(() => {});
    });
    await PushNotifications.register();
    live = true;
  })();
  // Sem permissão ainda (ou falhou): pode tentar de novo depois, quando for a hora de pedir.
  registered = run.catch(() => {
    registered = undefined;
  });
  return registered;
}

/**
 * Pede a permissão de avisos agora (botão "Ativar avisos" da tela do duelo por turnos), mesmo se o
 * jogador já recusou uma vez: o Android ainda mostra a janela na 2ª vez e, depois disso, responde
 * "negado" sem mostrar nada. Devolve se os avisos ficaram ligados. Fora do app Android: true.
 */
export async function askDuelPush(from: string): Promise<boolean> {
  if (!pushSupported()) return true;
  try {
    const { PushNotifications } = await plugin();
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive !== "granted") {
      track("push_permission_asked", { from });
      perm = await PushNotifications.requestPermissions();
      track("push_permission", { granted: perm.receive === "granted", from });
    }
    if (perm.receive !== "granted") return false;
    // Uma tentativa anterior sem permissão deixou `registered` resolvido sem registrar o token.
    if (!live) registered = undefined;
    await enableDuelPush({ ask: false });
    return true;
  } catch {
    return true;
  }
}

/** Tocar no aviso abre a partida (ou o lobby do duelo), o perfil, a liga ou a tela inicial (presente do jogo). */
export function followPushTaps(go: (route: string) => void) {
  if (!pushSupported()) return () => {};
  let stop: (() => void) | undefined;
  void plugin()
    .then(({ PushNotifications }) =>
      PushNotifications.addListener(
        "pushNotificationActionPerformed",
        ({ notification }) => {
          const data = (notification.data ?? {}) as Record<string, string>;
          track("push_opened", { kind: data.kind ?? "?" });
          go(
            data.route?.startsWith("/online") ||
              data.route?.startsWith("/profile") ||
              data.route === "/liga" ||
              data.route === "/"
              ? data.route
              : "/online",
          );
        },
      ),
    )
    .then((h) => (stop = () => void h.remove()))
    .catch(() => {});
  return () => stop?.();
}
