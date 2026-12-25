import { Compass } from "lucide-react";
import { BottomSheet } from "../../components/BottomSheet";
import { MT } from "../../i18n/match";
import { setUserProperty, track } from "../../services/telemetry";

/**
 * Mede quem liga e desliga o Assistente de jogo: evento `assistant_toggle` com `assistant` = on/off
 * e `from` (partida/ajustes), e a propriedade de usuário `assistant` com o estado atual. No GA4:
 * dimensão de evento "Assistente de jogo" (assistant) e de usuário "Assistente (estado)".
 */
export function reportAssistant(
  on: boolean,
  from: "partida" | "ajustes",
  extra: Record<string, string> = {},
) {
  track("assistant_toggle", { assistant: on ? "on" : "off", from, ...extra });
  setUserProperty("assistant", on ? "on" : "off");
}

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

/**
 * Antes de desligar o Assistente de jogo pelo botão da partida (25/12/2026, pedido do dono): explica
 * o que ele faz e que só existe nas 10 primeiras fases. Evento `assistant_off_prompt` com `choice`
 * (off/keep): quem desiste depois de ler conta como "keep".
 */
export function AssistantOffSheet({
  params,
  onOff,
  onKeep,
}: {
  params: Record<string, string>;
  onOff: () => void;
  onKeep: () => void;
}) {
  const keep = () => {
    track("assistant_off_prompt", { ...params, choice: "keep" });
    onKeep();
  };
  return (
    <BottomSheet
      title={MT.assistantOffTitle}
      onClose={keep}
      className="assistant-off-sheet"
    >
      <Compass aria-hidden="true" className="assistant-off-icon" />
      <p>{MT.assistantOffText}</p>
      <p className="assistant-off-when">{MT.assistantOffWhen}</p>
      <div className="assistant-off-actions">
        <button type="button" className="button primary" onClick={keep}>
          {MT.assistantKeep}
        </button>
        <button
          type="button"
          className="button online-ghost"
          onClick={() => {
            track("assistant_off_prompt", { ...params, choice: "off" });
            onOff();
          }}
        >
          {MT.assistantTurnOff}
        </button>
      </div>
    </BottomSheet>
  );
}
