/**
 * Gravação de sessão e mapa de toques (Microsoft Clarity), só no app Android que traz o plugin
 * nativo (`cordova-clarity`): serve para ver onde quem acabou de instalar se perde antes da
 * primeira jogada. Apps da loja mais antigos recebem este código pela atualização ao vivo, mas não
 * têm o plugin; aí nada acontece.
 *
 * Privacidade: campos de texto são sempre mascarados pelo Clarity; nomes de outros jogadores e o
 * que o jogador escreve levam `data-clarity-mask` (ver `CLARITY_MASK`). Nenhum dado pessoal vai nas
 * etiquetas (idioma, versão do pacote, se ainda é novato, origem da instalação e faixas de progresso).
 * O ID de usuário é um código aleatório do aparelho (o mesmo `wq_id` do GA4), sem dado pessoal.
 */
import { registerPlugin } from "@capacitor/core";
import { providerAllowed } from "./analytics/privacy";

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
  setCustomUserId?(id: string, success: Done, failure: Done): void;
  LogLevel: Record<string, string>;
}

const plugin = () =>
  (globalThis as { ClarityPlugin?: ClarityPluginApi }).ClarityPlugin;

/** O Clarity pode rodar aqui (Android com o plugin na versão da loja). */
export const clarityAvailable = () => providerAllowed("clarity") && !!plugin();

let started = false;

/**
 * Nome de tela e evento personalizado (plugin nativo do próprio app, a partir da 6.9 (68)): são as
 * etapas dos funis no painel do Clarity. Em versões da loja sem ele a chamada falha e é ignorada.
 */
const Funnel = registerPlugin<{
  event(o: { name: string }): Promise<void>;
}>("ClarityFunnel");

const ignore: Done = () => {};
let ready = false;
let lastScreen = "";
let pendingScreen = "";
const pendingEvents: string[] = [];
/**
 * Tela atual nas gravações, como evento `tela_<nome>` (funis e filtros no painel).
 *
 * Não usa `setCurrentScreenName`: cada troca de nome abre uma "página" nova no Clarity, e o app é
 * uma WebView só; a cada página nova a reprodução perde o conteúdo da WebView e mostra quadros
 * cinza/brancos ("Clarity is loading this web content") até recapturá-lo. Com o nome fixo, a
 * sessão fica uma página contínua e a gravação não pisca.
 */
export function clarityScreen(name: string) {
  if (!ready) {
    pendingScreen = name;
    return;
  }
  if (name === lastScreen) return;
  lastScreen = name;
  clarityEvent(`tela_${name}`);
}

/** Marco da sessão (ex.: `first_move`), para funis e filtros no Clarity. */
export function clarityEvent(name: string) {
  if (!ready) {
    // Guarda os da abertura até o Clarity iniciar (onde ele não existe, nunca inicia).
    if (pendingEvents.length < 20) pendingEvents.push(name);
    return;
  }
  void Funnel.event({ name }).catch(() => {});
}

/** O Clarity iniciou: manda a tela e os marcos que chegaram antes. */
function flush() {
  ready = true;
  if (pendingScreen) clarityScreen(pendingScreen);
  for (const e of pendingEvents.splice(0)) clarityEvent(e);
}

/** O plugin Cordova só fica pronto depois do `deviceready` (ele lê `device.platform`). */
function whenDeviceReady(run: () => void) {
  if ((globalThis as { device?: unknown }).device) run();
  else document.addEventListener("deviceready", run, { once: true });
}

/** Robô da Play (Firebase Test Lab), pelo plugin nativo; versões da loja sem o método: não é robô. */
const Robot = registerPlugin<{ isRobot(): Promise<{ robot?: boolean }> }>(
  "Telemetry",
);
const isRobot = async () => {
  try {
    return !!(await Robot.isRobot()).robot;
  } catch {
    return false;
  }
};

/** Liga a gravação uma vez por abertura do app, com etiquetas para filtrar no painel. */
/** Resolve `true` quando a gravação foi ligada (não liga fora do Android nem nos robôs). */
let recording: Promise<boolean> = Promise.resolve(false);

export function startClarity(tags: Record<string, string>) {
  if (started || !clarityAvailable()) return recording;
  started = true;
  // Robôs da Play não são gravados (não contam como sessões de jogadores).
  recording = isRobot().then((robot) => {
    if (!robot) initClarity(tags);
    return !robot;
  });
  return recording;
}

function initClarity(tags: Record<string, string>) {
  whenDeviceReady(() => {
    const c = plugin();
    if (!c) return;
    try {
      c.initialize(CLARITY_PROJECT, flush, ignore, {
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

/** Etiqueta que chega depois da abertura (ex.: origem da instalação, lida de forma assíncrona). */
export function clarityTag(key: string, value: string) {
  void recording.then((on) => on && clarityTagNow(key, value));
}
function clarityTagNow(key: string, value: string) {
  whenDeviceReady(() => {
    try {
      plugin()?.setCustomTag(key, value, ignore, ignore);
    } catch {
      /* Medição é opcional. */
    }
  });
}

/** ID do jogador nas gravações: o mesmo código aleatório do GA4 (`wq_id`), para cruzar os dois. */
export function clarityUser(id: string) {
  void recording.then((on) => on && clarityUserNow(id));
}
function clarityUserNow(id: string) {
  whenDeviceReady(() => {
    try {
      plugin()?.setCustomUserId?.(id, ignore, ignore);
    } catch {
      /* Medição é opcional. */
    }
  });
}
