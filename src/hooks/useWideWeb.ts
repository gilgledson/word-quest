import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

/**
 * Largura a partir da qual a versão web troca a coluna do celular pelo painel de computador (menu
 * lateral + tela inicial em blocos). Referência: docs/referencias/web-larga-chatgpt.webp.
 */
export const WIDE_QUERY = "(min-width: 1100px)";

const wideNow = () =>
  !Capacitor.isNativePlatform() &&
  typeof window !== "undefined" &&
  !!window.matchMedia?.(WIDE_QUERY).matches;

/**
 * Verdadeiro na versão web em tela larga (computador, tablet deitado no navegador). O app instalado
 * (Android) fica sempre com o layout do celular, mesmo num tablet.
 */
export function useWideWeb() {
  const [wide, setWide] = useState(wideNow);
  useEffect(() => {
    if (Capacitor.isNativePlatform() || !window.matchMedia) return;
    const mq = window.matchMedia(WIDE_QUERY);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return wide;
}
