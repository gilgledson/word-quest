import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { isPortal, isSealedPortal, PRIVACY_URL } from "../services/platform";
import { track } from "../services/telemetry";
import { privacyNoticeT as t } from "../i18n/screens";

const DISMISS_KEY = "wq-privacy-ok";
const dismissed = () => {
  try {
    return !!localStorage.getItem(DISMISS_KEY);
  } catch {
    return false;
  }
};

/**
 * Portal CrazyGames: o jogo coleta dados além do SDK deles (progresso no Firebase, medição), então a
 * regra pede um aviso de privacidade ao jogador novo, simples e sem bloquear o jogo. Usa o lugar e o
 * visual da faixa da web (que não aparece no portal) e some no "OK".
 */
export function PrivacyNotice({ visible }: { visible: boolean }) {
  const [closed, setClosed] = useState(dismissed);
  // Portal fechado (Playgama, GamePix): o jogo não coleta nada fora do SDK deles, e a GamePix proíbe
  // link para fora (inclusive o da política de privacidade).
  if (!visible || closed || !isPortal() || isSealedPortal()) return null;
  const ok = () => {
    setClosed(true);
    track("privacy_notice_ok");
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* Sem armazenamento, o aviso volta na próxima visita. */
    }
  };
  return (
    <aside className="web-app-bar privacy-notice" aria-label={t.label}>
      <p className="web-app-bar-main">
        <ShieldCheck size={20} aria-hidden="true" />
        <span>
          <small>
            {t.text}{" "}
            <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
              {t.link}
            </a>
            .
          </small>
        </span>
      </p>
      <button type="button" className="privacy-notice-ok" onClick={ok}>
        OK
      </button>
    </aside>
  );
}
