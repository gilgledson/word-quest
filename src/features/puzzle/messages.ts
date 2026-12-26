import { MT } from "../../i18n/match";

/** Dados de uma jogada confirmada: pontos ganhos, pontos perdidos e letras erradas devolvidas. */
export interface MoveResult {
  won: number;
  penalty: number;
  returned: number;
}
/**
 * Resumo da jogada do jogador depois de confirmar, em frases curtas (cabe numa linha):
 * pontos ganhos, pontos perdidos e quantas letras erradas voltaram ao banco.
 */
export function confirmMessage({ won, penalty, returned }: MoveResult) {
  return [
    won ? `+${MT.points(won)}` : MT.noRightLetter,
    penalty ? `−${MT.points(penalty)}` : "",
    returned ? MT.returned(returned) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export type ChipTone = "good" | "bad" | "info";
export interface MessageChip {
  tone: ChipTone;
  text: string;
}
/**
 * O mesmo resumo em etiquetas coloridas, montadas dos dados da jogada (e não do texto, que muda com
 * o idioma): verde para os pontos ganhos, vermelho para as letras erradas e o desconto juntos e, com
 * `timeUp`, cinza-azulado na frente para o tempo esgotado.
 */
export function confirmChips(
  { won, penalty, returned }: MoveResult,
  timeUp = false,
): MessageChip[] {
  const chips: MessageChip[] = [];
  if (timeUp) chips.push({ tone: "info", text: MT.timeUpChip });
  if (won) chips.push({ tone: "good", text: `+${MT.points(won)}` });
  const bad = [
    returned ? MT.wrongLetters(returned) : won ? "" : MT.noRightLetter,
    penalty ? `−${penalty}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (bad) chips.push({ tone: "bad", text: bad });
  return chips;
}

/**
 * O que o painel da pista mostra depois do ✓: a jogada, o lembrete que acompanha o resumo (ex.: a
 * regra das letras úteis, até o fim do primeiro duelo) e se o relógio do turno confirmou por ele.
 */
export interface MoveSummary {
  move: MoveResult;
  note?: string;
  timeUp?: boolean;
  /**
   * Jogada do rival logo depois de um erro do jogador: as duas ficam juntas no painel (o erro sumia
   * em pouco mais de 1 s, coberto pelo aviso do rival, e o placar parecia ter caído sozinho).
   */
  rival?: string;
}
/** O resumo inteiro numa frase: é o aviso da partida e o que o leitor de tela lê. */
export function summaryText({ move, note, timeUp, rival }: MoveSummary) {
  const text = [confirmMessage(move), note].filter(Boolean).join(" · ");
  const own = timeUp ? MT.timeUp(text) : text;
  return rival ? `${MT.you}: ${own}. ${rival}` : own;
}
