/**
 * PostHog como mais um destino de `track()` (services/telemetry.ts). Este módulo é leve e vai no
 * pacote principal: decide, enfileira e filtra. O SDK (`posthogSdk.ts`, ~80 KB gzip) só é baixado
 * por `import()` depois que o jogo ficou pronto — e só quando a coleta está liberada.
 *
 * Garantias:
 * - inicia uma vez só (StrictMode, várias chamadas, telas remontando);
 * - sem token, sem rede, cota esgotada ou SDK com erro: o jogo segue igual, nada é lançado;
 * - eventos e erros antes do início ficam numa fila curta EM MEMÓRIA, com a hora real, e só saem
 *   se a coleta for liberada nesta sessão; senão são descartados;
 * - só eventos e propriedades da lista permitida (allowlist.ts);
 * - marcos de primeira vez não se repetem na mesma sessão;
 * - erros: o mesmo erro uma vez por sessão, no máximo 20 por sessão.
 */
import {
  ONCE_PER_SESSION,
  POSTHOG_EVENTS,
  TIMED_EVENTS,
  sanitizeProps,
  scrubText,
  type Props,
} from "./allowlist";
import { gameModeOf, worldOf } from "./analyticsContext";
import { onConsentChange, posthogDecision } from "./privacy";
import type { FlagSource } from "./flags";
import type { PosthogConfig } from "./posthogConfig";

/** O que o resto do jogo usa do cliente (implementado em posthogSdk.ts). */
export interface PosthogClient {
  capture(name: string, props: Props, timestamp?: Date): void;
  captureException(error: Error, props: Props, timestamp?: Date): void;
  setScreen(screen: string): void;
  optOut(): void;
}
/** O que o SDK precisa do jogo (posthogHost.ts). Passado ao chunk do SDK, que não importa o jogo. */
export interface PosthogHost {
  platform: string;
  buildVersion: string;
  native: boolean;
  lang(): string;
  appVersion(): Promise<string | undefined>;
  accountUid(): string | undefined;
  onAccountChange(cb: (uid: string | undefined) => void): void;
  setFlagSource(source: FlagSource): void;
}

export type PosthogLoader = (
  config: PosthogConfig,
  host: PosthogHost,
) => Promise<PosthogClient | undefined>;

type State = "idle" | "loading" | "on" | "off";
interface Queued {
  kind: "event" | "error";
  name: string;
  props: Props;
  error?: Error;
  at: Date;
}

const QUEUE_MAX = 100;
const ERRORS_MAX = 20;

let state: State = "idle";
let reason = "";
let client: PosthogClient | undefined;
let queue: Queued[] = [];
const sentOnce = new Set<string>();
const errorPrints = new Set<string>();
let errorsSent = 0;
let readyAt: number | undefined;
let screen = "";
let stopConsent: (() => void) | undefined;
/** Sem o jogo (testes): só o básico. O `main.tsx` passa o de verdade (posthogHost.ts). */
const NO_HOST: PosthogHost = {
  platform: "web",
  buildVersion: "",
  native: false,
  lang: () => "",
  appVersion: async () => undefined,
  accountUid: () => undefined,
  onAccountChange: () => {},
  setFlagSource: () => {},
};
let lastHost = NO_HOST;

/**
 * Portal fechado (Playgama, GamePix, Y8): a condição é constante no build, então o `import()` some
 * e o pacote nem leva o código do SDK.
 */
const SEALED_BUILD =
  import.meta.env.VITE_PLATFORM === "playgama" ||
  import.meta.env.VITE_PLATFORM === "gamepix" ||
  import.meta.env.VITE_PLATFORM === "y8" ||
  import.meta.env.VITE_PLATFORM === "playkovo";
const defaultLoader: PosthogLoader = (config, host) =>
  SEALED_BUILD
    ? Promise.resolve(undefined)
    : import("./posthogSdk").then((m) => m.startPosthogClient(config, host));
let loader: PosthogLoader = defaultLoader;

/** Estado para a tela de diagnóstico e os testes. */
export const posthogState = () => ({ state, reason, queued: queue.length });

/** O jogo ficou pronto (`app_ready`): base do `ms_since_ready` dos marcos do funil. */
export function markPosthogReady(now = performance.now()) {
  readyAt ??= now;
}

/** Tela atual (para `game_mode`). */
export function setPosthogScreen(name: string) {
  screen = name;
  client?.setScreen(name);
}

function enqueue(item: Queued) {
  if (state === "off") return;
  if (queue.length >= QUEUE_MAX) queue.shift();
  queue.push(item);
}

/** Evento de negócio vindo de `track()`. */
export function posthogCapture(name: string, params: Record<string, unknown>) {
  if (state === "off" || !POSTHOG_EVENTS.has(name)) return;
  if (ONCE_PER_SESSION.has(name)) {
    if (sentOnce.has(name)) return;
    sentOnce.add(name);
  }
  const extra: Record<string, unknown> = {};
  if (TIMED_EVENTS.has(name) && readyAt !== undefined)
    extra.ms_since_ready = Math.round(performance.now() - readyAt);
  const mode = gameModeOf(screen);
  if (mode) extra.game_mode = mode;
  const world = worldOf(params);
  if (world) extra.world_id = world;
  const props = sanitizeProps({ ...params, ...extra });
  if (state === "on" && client) {
    safe(() => client!.capture(name, props));
    return;
  }
  enqueue({ kind: "event", name, props, at: new Date() });
}

/**
 * Erro técnico (exceção solta, promessa rejeitada, erro de renderização, falha de carregar um
 * arquivo). Falhas esperadas do jogo (sem moedas, palavra errada, sem rede no duelo) NÃO passam
 * por aqui: são eventos de negócio.
 */
export function posthogError(error: unknown, source: string) {
  if (state === "off") return;
  const e = error instanceof Error ? error : new Error(String(error));
  const message = scrubText(`${e.name}: ${e.message}`, 200);
  const print = `${source}|${message.slice(0, 120)}`;
  if (errorPrints.has(print) || errorsSent >= ERRORS_MAX) return;
  errorPrints.add(print);
  errorsSent++;
  const clean = new Error(scrubText(e.message, 200));
  clean.name = e.name;
  clean.stack = e.stack ? scrubText(e.stack, 4000) : undefined;
  const props = sanitizeProps({
    source,
    ...(gameModeOf(screen) ? { game_mode: gameModeOf(screen) } : {}),
    screen,
  });
  if (state === "on" && client) {
    safe(() => client!.captureException(clean, props));
    return;
  }
  enqueue({ kind: "error", name: source, props, error: clean, at: new Date() });
}

function safe(run: () => void) {
  try {
    run();
  } catch {
    /* Medição nunca chega ao jogador. */
  }
}

function turnOff(why: string) {
  state = "off";
  reason = why;
  queue = [];
}

/**
 * Liga o PostHog se a coleta estiver liberada (privacy.ts). Idempotente: só a primeira chamada
 * faz algo. Não bloqueia: o SDK chega por `import()` e a fila sai quando ele estiver pronto.
 */
export function startPosthog(host?: PosthogHost): Promise<void> {
  if (host) lastHost = host;
  stopConsent ??= onConsentChange((consent) => {
    if (consent === "denied") {
      if (client) safe(() => client!.optOut());
      client = undefined;
      turnOff("consent_denied");
    } else if (state === "off" && reason === "no_consent") {
      state = "idle";
      void startPosthog();
    }
  });
  if (state !== "idle") return Promise.resolve();
  const decision = posthogDecision();
  if (!decision.on) {
    turnOff(decision.reason);
    return Promise.resolve();
  }
  state = "loading";
  return loader(decision.config, lastHost)
    .then((c) => {
      if (state !== "loading") return; // desligado enquanto carregava
      if (!c) return turnOff("sdk_unavailable");
      client = c;
      state = "on";
      reason = "";
      if (screen) safe(() => c.setScreen(screen));
      const pending = queue;
      queue = [];
      for (const item of pending)
        safe(() =>
          item.kind === "event"
            ? c.capture(item.name, item.props, item.at)
            : c.captureException(item.error!, item.props, item.at),
        );
    })
    .catch(() => turnOff("sdk_load_failed"));
}

// ---------------------------------------------------------------------------------------------
// Testes

export function setPosthogLoaderForTests(fn: PosthogLoader | undefined) {
  loader = fn ?? defaultLoader;
}
export function resetPosthogForTests() {
  state = "idle";
  reason = "";
  client = undefined;
  queue = [];
  sentOnce.clear();
  errorPrints.clear();
  errorsSent = 0;
  readyAt = undefined;
  screen = "";
  stopConsent?.();
  stopConsent = undefined;
}
