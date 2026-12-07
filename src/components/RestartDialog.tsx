import { useEffect, useRef } from "react";
import { MT } from "../i18n/match";

/**
 * Confirmação do botão de reiniciar (barra de cima da partida), no visual da janela de trocar
 * letras: "Você realmente quer reiniciar a partida?", com Cancelar e Reiniciar.
 */
export function RestartDialog({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <div
      className="swap-backdrop"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <div
        className="swap-dialog restart-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="restart-title"
        aria-describedby="restart-text"
      >
        <h2 id="restart-title">{MT.restartConfirm}</h2>
        <p id="restart-text">{MT.restartLoss}</p>
        <div className="swap-actions">
          <button ref={cancel} onClick={onCancel}>
            {MT.cancel}
          </button>
          <button className="primary" onClick={onConfirm}>
            {MT.restartYes}
          </button>
        </div>
      </div>
    </div>
  );
}
