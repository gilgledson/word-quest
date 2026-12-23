/**
 * Gravação de sessão do PostHog — PREPARADA, DESLIGADA (docs/posthog/replay.md).
 *
 * Nada aqui grava: o SDK sobe com `disable_session_recording: true` e o pacote em uso nem traz o
 * gravador. Este módulo guarda a regra do piloto para quando ele for aprovado:
 * - nunca junto com o Clarity: o Clarity grava só no app Android; o piloto do PostHog fica na web
 *   e nos portais abertos, onde o Clarity não existe;
 * - decisão no INÍCIO da sessão (amostra determinística), sem esperar um abandono futuro;
 * - prioridade: primeira sessão de jogador novo, tutorial, layout compacto, sessão com erro (pelo
 *   buffer de ~1 min do gatilho por evento `$exception`, configurado no painel);
 * - mascaramento total de texto e campos, sem canvas, sem rede (corpo/cabeçalho), sem console,
 *   loja/compra/perfil bloqueados.
 */
import type { LayoutCategory } from "./layout";

export interface ReplayContext {
  enabled: boolean;
  clarityRunning: boolean;
  newPlayer: boolean;
  layout: LayoutCategory;
  /** Número de 0 a 1 sorteado uma vez por sessão (ex.: hash do id da sessão). */
  sessionRoll: number;
}

/** Amostras do piloto (proposta; só valem com aprovação). */
export const REPLAY_SAMPLE = { newPlayer: 0.2, compact: 0.1, other: 0 };

export function shouldRecord(c: ReplayContext): boolean {
  if (!c.enabled || c.clarityRunning) return false;
  if (c.newPlayer) return c.sessionRoll < REPLAY_SAMPLE.newPlayer;
  if (c.layout === "compact_landscape")
    return c.sessionRoll < REPLAY_SAMPLE.compact;
  return c.sessionRoll < REPLAY_SAMPLE.other;
}

/** Seletores que nunca aparecem na gravação (loja, compras, perfil, nomes e textos do jogador). */
export const REPLAY_BLOCK_SELECTOR = [
  ".ph-no-capture",
  "[data-clarity-mask]",
  "[data-analytics-block]",
].join(",");

/** Opções de `session_recording` para o piloto (não usadas enquanto desligado). */
export const REPLAY_OPTIONS = {
  maskAllInputs: true,
  maskTextSelector: "*",
  blockSelector: REPLAY_BLOCK_SELECTOR,
  recordHeaders: false,
  recordBody: false,
  captureCanvas: { recordCanvas: false },
} as const;
