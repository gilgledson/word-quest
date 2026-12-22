import { useEffect, useRef } from "react";
import { MT } from "../i18n/match";

/**
 * Pergunta de sim/não dentro do jogo, no visual da janela de trocar letras. No lugar do
 * `window.confirm`: nos portais (jogo dentro de iframe) o alerta nativo pode ser bloqueado e
 * responder "não" sozinho, ou aparecer com o endereço do portal por cima.
 */
export function ConfirmDialog({
  title,
  yes,
  onCancel,
  onConfirm,
}: {
  title: string;
  yes: string;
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
        aria-labelledby="confirm-title"
      >
        <h2 id="confirm-title">{title}</h2>
        <div className="swap-actions">
          <button ref={cancel} onClick={onCancel}>
            {MT.cancel}
          </button>
          <button className="primary" onClick={onConfirm}>
            {yes}
          </button>
        </div>
      </div>
    </div>
  );
}
