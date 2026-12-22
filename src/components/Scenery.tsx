import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { shellT } from "../i18n/screens";

/**
 * Shared production artwork derived from the approved WordQuest visual. Na partida, o tabuleiro
 * comprado (game/boards) pode trocar o cenário pelo do tema (`src`).
 */
export function Scenery({ src }: { src?: string }) {
  return (
    <img
      className="scenery"
      src={src ?? "/art/village-approved-v1.webp"}
      alt={shellT.scenery}
      decoding="async"
      fetchPriority="high"
    />
  );
}

/**
 * Cenário da partida no palco (src/web/stage.ts), atrás da janela inteira: fora de 16:9 o <body> é mais
 * baixo que a janela e corta o que passa dele. O elemento é criado à mão porque o React põe no <body> o
 * que se pendura direto no <html>.
 */
export function StageScenery({ src }: { src?: string }) {
  const [host] = useState(() => {
    const el = document.createElement("div");
    el.className = "stage-scenery";
    el.setAttribute("aria-hidden", "true");
    return el;
  });
  useLayoutEffect(() => {
    document.documentElement.append(host);
    return () => host.remove();
  }, [host]);
  return createPortal(<Scenery src={src} />, host);
}
