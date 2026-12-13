/**
 * Camadas de orientação da partida (janelas, tutorial guiado, dicas, faixa de passos). Só uma
 * aparece por vez, na ordem de prioridade abaixo. A dica que espera não é marcada como vista,
 * então ela volta sozinha assim que a camada da frente some (é a fila).
 */
export type Layer = "modal" | "coach" | "tip" | "joker" | "strip" | "none";

export interface LayerState {
  /** Uma janela da partida está aberta (Trocar letras, Itens). */
  modalOpen: boolean;
  /** A partida acabou: o resultado ocupa o fim da tela. */
  complete: boolean;
  /** Tutorial guiado da primeira palavra (mãozinha + escurecimento). */
  coach: boolean;
  /** Há uma dica do tour pendente (Um de cada vez, Trocar e Dica…). */
  tip: boolean;
  /** A dica espera: o rival está jogando e o jogador precisa ver a jogada antes. */
  tipHeld: boolean;
  /** Apresentação do curinga pendente. */
  joker: boolean;
  /** Faixa de passos 1/4–4/4 do tutorial. */
  strip: boolean;
}

export function activeLayer(s: LayerState): Layer {
  if (s.modalOpen) return "modal";
  if (s.complete) return "none";
  if (s.coach) return "coach";
  // Dica pendente (mesmo esperando o rival) segura a faixa: as duas nunca aparecem juntas.
  if (s.tip) return s.tipHeld ? "none" : "tip";
  if (s.joker) return "joker";
  if (s.strip) return "strip";
  return "none";
}
