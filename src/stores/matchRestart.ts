import { create } from "zustand";

/**
 * Botão de reiniciar a partida na barra de cima (Layout), ao lado da engrenagem. A partida em
 * andamento registra aqui o que fazer no toque (e se dá para reiniciar agora); sem registro, o
 * botão não aparece — no duelo online, no Desafio do Dia, na Torre e no tutorial ele não existe.
 */
export interface MatchRestart {
  /** Na vez do rival o botão fica apagado: a jogada dele ainda está acontecendo. */
  disabled: boolean;
  onRestart: () => void;
}
export const useMatchRestart = create<{
  restart?: MatchRestart;
  set: (restart?: MatchRestart) => void;
}>((set) => ({
  set: (restart) => set({ restart }),
}));
