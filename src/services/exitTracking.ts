/**
 * Onde o jogador sai do jogo (medição de desistência, 17/12/2026).
 *
 * - `app_hidden`: o app foi para segundo plano (início do Android, outro app, fechar pela lista de
 *   apps). Leva a tela, quanto tempo ficou nela e, no meio de uma partida, a rodada e o placar. É o
 *   último evento de quem desiste e não volta: no GA4, "o que veio por último" de quem não voltou.
 * - `match_abandon`: saiu de uma partida sem terminar (voltar/outra tela ou fechando o app) e não
 *   voltou a ela em 5 minutos. Fica guardado no aparelho e é enviado quando os 5 minutos passam
 *   (com o app aberto) ou na próxima abertura; quem nunca mais abre fica só no `app_hidden`.
 *
 * As saídas também viram marcos no Clarity (`saiu_do_app`, `saiu_da_partida`), na hora, para achar
 * as gravações de quem desistiu.
 */
import { clarityEvent } from "./clarity";
import { track } from "./telemetry";

type Params = Record<string, string | number | boolean>;
/** Partida aberta na tela: a chave (sessão) e o retrato dela na hora de sair. */
interface ActiveMatch {
  key: string;
  info: () => Params | null;
}
interface Pending {
  key: string;
  info: Params;
  /** voltar = saiu pela navegação do jogo; app = o app foi para segundo plano. */
  via: "voltar" | "app";
  at: number;
}

export const ABANDON_MS = 5 * 60_000;
const PENDING_KEY = "wq-abandon";

let screen = "outra";
let screenAt = Date.now();
let match: ActiveMatch | null = null;
let hiddenAt = 0;
let started = false;

const now = () => Date.now();

function readPending(): Pending | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as Pending) : null;
  } catch {
    return null;
  }
}
function writePending(p: Pending | null) {
  try {
    if (p) localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    /* sem localStorage: a desistência deste aparelho não é medida */
  }
}

/** Manda a desistência guardada se já passaram 5 minutos sem voltar à partida. */
export function flushAbandon(at = now()) {
  const p = readPending();
  if (!p || at - p.at < ABANDON_MS) return;
  writePending(null);
  track("match_abandon", {
    ...p.info,
    via: p.via,
    away_min: Math.min(Math.round((at - p.at) / 60_000), 1440),
  });
}

/** Tela atual (chamado a cada troca de tela, junto com o `screen_view`). */
export function noteScreen(name: string) {
  if (name === screen) return;
  screen = name;
  screenAt = now();
  flushAbandon();
}

/**
 * Partida em andamento na tela. Voltar à mesma partida antes dos 5 minutos cancela a desistência
 * guardada. Devolve a função de saída: `leave(true)` quando a partida terminou (não é desistência).
 */
export function enterMatch(key: string, info: () => Params | null) {
  const p = readPending();
  if (p && p.key === key) writePending(null);
  else flushAbandon();
  const mine: ActiveMatch = { key, info };
  match = mine;
  return (finished = false) => {
    if (match === mine) match = null;
    if (finished) return;
    const snapshot = info();
    if (!snapshot) return;
    writePending({ key, info: snapshot, via: "voltar", at: now() });
    clarityEvent("saiu_da_partida");
  };
}

/** A partida da tela terminou: nada de desistência para ela. */
export function finishMatch(key: string) {
  if (match?.key === key) match = null;
  const p = readPending();
  if (p?.key === key) writePending(null);
}

function onHidden() {
  if (hiddenAt) return;
  hiddenAt = now();
  const info = match?.info() ?? null;
  track("app_hidden", {
    screen,
    screen_s: Math.min(Math.round((hiddenAt - screenAt) / 1000), 3600),
    in_match: !!info,
    ...(info ?? {}),
  });
  clarityEvent("saiu_do_app");
  if (match && info)
    writePending({ key: match.key, info, via: "app", at: hiddenAt });
}

function onVisible() {
  if (!hiddenAt) return;
  hiddenAt = 0;
  const p = readPending();
  // Voltou para a mesma partida que estava aberta (o app ficou na memória): não desistiu.
  if (p && p.via === "app" && match?.key === p.key) writePending(null);
  else flushAbandon();
}

const onVisibility = () =>
  document.visibilityState === "hidden" ? onHidden() : onVisible();
let timer = 0;

/** Passa a ouvir as saídas do app (uma vez por abertura). */
export function startExitTracking() {
  if (started || typeof document === "undefined") return;
  started = true;
  flushAbandon();
  // Na captura, antes de quem escuta no `document`: o SDK da Playgama manda a fila de eventos no
  // listener dele, e o que entrasse depois se perderia com a aba fechada.
  window.addEventListener("visibilitychange", onVisibility, true);
  window.addEventListener("pagehide", onHidden, true);
  window.addEventListener("pageshow", onVisible);
  // Saiu pela navegação e ficou no app: os 5 minutos contam com o app aberto também.
  // Com o app em segundo plano espera: ele pode voltar direto para a partida.
  timer = window.setInterval(() => {
    if (!hiddenAt) flushAbandon();
  }, 60_000);
}

/** Só para os testes. */
export function resetExitTracking() {
  if (started) {
    window.removeEventListener("visibilitychange", onVisibility, true);
    window.removeEventListener("pagehide", onHidden, true);
    window.removeEventListener("pageshow", onVisible);
    window.clearInterval(timer);
    started = false;
  }
  screen = "outra";
  screenAt = now();
  match = null;
  hiddenAt = 0;
  writePending(null);
}
