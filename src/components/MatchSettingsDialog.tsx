import { useEffect, useRef } from "react";
import { Settings } from "lucide-react";
import { SettingsToggles } from "../features/SettingsToggles";
import { shellT as t } from "../i18n/screens";

/**
 * Ajustes por cima da partida: a engrenagem do topo abria o Perfil e tirava o jogador do jogo
 * (contava como desistência). Aqui só ficam as chaves que não reabrem o app; o idioma e o resto
 * continuam na aba Ajustes do Perfil.
 */
export function MatchSettingsDialog({ onClose }: { onClose: () => void }) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  return (
    <div
      className="swap-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div
        className="swap-dialog match-settings"
        role="dialog"
        aria-modal="true"
        aria-labelledby="match-settings-title"
      >
        <h2 id="match-settings-title">
          <Settings size={20} aria-hidden="true" /> {t.settings}
        </h2>
        <div className="match-settings-list">
          <SettingsToggles />
        </div>
        <div className="swap-actions">
          <button ref={back} className="primary" onClick={onClose}>
            {t.settingsBack}
          </button>
        </div>
      </div>
    </div>
  );
}
