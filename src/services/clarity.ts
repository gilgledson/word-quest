/**
 * Gravação de sessão e mapa de toques (Microsoft Clarity), só no app Android que traz o plugin
 * nativo (`cordova-clarity`): serve para ver onde quem acabou de instalar se perde antes da
 * primeira jogada. Apps da loja mais antigos recebem este código pela atualização ao vivo, mas não
 * têm o plugin; aí nada acontece.
 *
 * Privacidade: campos de texto são sempre mascarados pelo Clarity; nomes de outros jogadores e o
 * que o jogador escreve levam `data-clarity-mask` (ver `CLARITY_MASK`). Nenhum dado pessoal vai nas
 * etiquetas (só idioma, versão do pacote e se ainda é novato).
 */
import { Capacitor } from "@capacitor/core";

export const CLARITY_PROJECT = "zpj6dkcal1";

/** Atributo que esconde um trecho da tela nas gravações (e tudo dentro dele). */
export const CLARITY_MASK = { "data-clarity-mask": "True" } as const;

type Done = (message: unknown) => void;
interface ClarityPluginApi {
  initialize(
    projectId: string,
    success: Done,
    failure: Done,
    config?: { isIonic?: boolean; logLevel?: string },
  ): void;
  setCustomTag(key: string, value: string, success: Done, failure: Done): void;
  LogLevel: Record<string, string>;
}

const plugin = () =>
  (globalThis as { ClarityPlugin?: ClarityPluginApi }).ClarityPlugin;

/** O Clarity pode rodar aqui (Android com o plugin na versão da loja). */
export const clarityAvailable = () =>
  Capacitor.getPlatform() === "android" && !!plugin();

let started = false;
const ignore: Done = () => {};

/** O plugin Cordova só fica pronto depois do `deviceready` (ele lê `device.platform`). */
function whenDeviceReady(run: () => void) {
  if ((globalThis as { device?: unknown }).device) run();
  else document.addEventListener("deviceready", run, { once: true });
}

/** Liga a gravação uma vez por abertura do app, com etiquetas para filtrar no painel. */
export function startClarity(tags: Record<string, string>) {
  if (started || !clarityAvailable()) return;
  started = true;
  whenDeviceReady(() => {
    const c = plugin();
    if (!c) return;
    try {
      c.initialize(CLARITY_PROJECT, ignore, ignore, {
        isIonic: true,
        logLevel: import.meta.env.DEV ? c.LogLevel.Verbose : c.LogLevel.None,
      });
      for (const [k, v] of Object.entries(tags))
        c.setCustomTag(k, v, ignore, ignore);
    } catch {
      /* Medição é opcional. */
    }
  });
}
