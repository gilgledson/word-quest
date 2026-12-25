import { Compass } from "lucide-react";
import { MT } from "../../i18n/match";

/**
 * "Assistente de jogo" no cartão da pista, no lugar do "→ HORIZONTAL · 4 LETRAS": bússola, nome e
 * interruptor. Liga e desliga as sugestões automáticas (`assistAuto`) e o guia livre do 1º duelo,
 * sem ir às configurações. Referências em docs/referencias/assistente-*.png (24/12/2026).
 */
export function AssistantToggle({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={on ? MT.assistantOn : MT.assistantOff}
      className={`assistant-toggle${on ? " on" : ""}`}
      onClick={() => onChange(!on)}
    >
      <Compass aria-hidden="true" className="assistant-toggle-icon" />
      <span className="assistant-toggle-name">{MT.assistant}</span>
      <span className="assistant-toggle-switch" aria-hidden="true">
        <span className="assistant-toggle-knob" />
      </span>
    </button>
  );
}
