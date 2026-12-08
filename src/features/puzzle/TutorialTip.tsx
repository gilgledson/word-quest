import { useEffect, useState } from "react";
import { tipText as t } from "../../i18n/tutorial";

const LAST = 4;
interface Props {
  /** Passo da jogada: 1 escolher a letra, 2 confirmar, 3 vez do rival. */
  step: number;
  /** Letra do banco que serve na casa azul (só no primeiro passo): o passo diz qual tocar. */
  letter?: string;
  botTurn: boolean;
  /** Outra orientação está na frente: a faixa fica montada (guarda o passo) mas some. */
  hidden?: boolean;
  /** Chamado ao terminar (o jogador volta a jogar depois do rival, ou toca "Entendi"). */
  onDone: () => void;
  /** "Pular" antes do fim; sem ele, vale `onDone`. */
  onSkip?: () => void;
  /** A dica mostrada mudou (1 a 4): vira etapa do funil do tutorial no Clarity. */
  onShown?: (step: number) => void;
}
/**
 * Dica contextual da fase 1: acompanha a primeira rodada em 4 passos. Depois que o rival joga, o
 * último passo explica que a vez voltou e como se vence; some no "Entendi" ou na jogada seguinte.
 */
export function TutorialTip({
  step,
  letter,
  botTurn,
  hidden,
  onDone,
  onSkip,
  onShown,
}: Props) {
  const [sawRival, setSawRival] = useState(false);
  const back = sawRival && !botTurn;
  useEffect(() => {
    if (botTurn) setSawRival(true);
    // A vez voltou e o jogador já colocou outra letra: o tutorial cumpriu o papel.
    else if (sawRival && step === 2) onDone();
    // onDone só grava a preferência; não precisa reiniciar o efeito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botTurn, sawRival, step]);
  const shown = back ? LAST : step;
  useEffect(() => {
    onShown?.(shown);
    // Só quando a dica muda; a função nova a cada render não conta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  return (
    <div
      className={`tutorial-tip ${shown === 3 || hidden ? "quiet" : ""}`}
      role="note"
    >
      <b>
        {shown}/{LAST}
      </b>
      <span>
        {shown === 1 && letter ? t.tapLetter(letter) : t.steps[shown]}
      </span>
      <button type="button" onClick={back ? onDone : (onSkip ?? onDone)}>
        {back ? t.gotIt : t.skip}
      </button>
    </div>
  );
}
