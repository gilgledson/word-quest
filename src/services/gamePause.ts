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

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useGamePaused(): boolean {
  return useSyncExternalStore(subscribe, isGamePaused, isGamePaused);
}
