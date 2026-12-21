import { useSyncExternalStore } from "react";

/**
 * Pausa pedida pela plataforma (hoje só o Playgama Bridge: aba escondida, sobreposição do portal ou
 * anúncio na tela). Enquanto vale, a vez do rival não anda e a película `PauseShield` segura os
 * toques; ao soltar, o jogo segue de onde estava. Fora de um portal nunca liga.
 */
let paused = false;
const listeners = new Set<() => void>();

export function setGamePaused(on: boolean) {
  if (paused === on) return;
  paused = on;
  listeners.forEach((l) => l());
}

export const isGamePaused = () => paused;

/**
 * Quem pausou pode conferir se a pausa ainda vale (a plataforma às vezes não avisa a volta, e a
 * película prendia o jogo). `byTouch`: o jogador tocou na película — o toque chegou ao jogo, então
 * nada da plataforma (anúncio, menu) está por cima e a pausa pode soltar. Sem toque (o jogo voltou
 * ao foco), só solta se a plataforma confirmar.
 */
let resync: ((byTouch: boolean) => void) | undefined;
export function setPauseResync(fn: ((byTouch: boolean) => void) | undefined) {
  resync = fn;
}
export function resyncGamePause(byTouch = false) {
  if (paused) resync?.(byTouch);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useGamePaused(): boolean {
  return useSyncExternalStore(subscribe, isGamePaused, isGamePaused);
}
