import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

/**
 * Quando a versão web troca a coluna do celular pelo painel de computador (menu lateral + tela
 * inicial em blocos). Referência: docs/referencias/web-larga-chatgpt.webp.
 *
 * Deitada, a partir de 1000px de largura (cobre os iframes da CrazyGames 1077×606 e 1080×607).
 * Abaixo de 541px de altura fica o layout de celular deitado (`max-height: 540px` nos CSS), que
 * cobre 907×510, 821×462 e 800×450: as duas faixas não se sobrepõem.
 */
export const WIDE_QUERY =
  "(min-width: 1000px) and (min-height: 541px) and (orientation: landscape)";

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
