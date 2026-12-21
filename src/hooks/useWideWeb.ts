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

/**
 * Telas de menu (tela inicial, Loja, Diário, Perfil, Online, Liga…) com o menu lateral: além da
 * faixa larga, a web deitada baixa a partir de 780×440 (iframes da CrazyGames 800×450, 821×462 e
 * 907×510), no "largo compacto" (wide.css, `max-height: 540px`). A partida, o mapa e o Construtor
 * seguem no layout de celular deitado nessa faixa. Celulares deitados (altura até ~430px) ficam fora.
 */
export const SIDENAV_QUERY =
  "(min-width: 780px) and (min-height: 440px) and (orientation: landscape)";

const matchesNow = (query: string) =>
  !Capacitor.isNativePlatform() &&
  typeof window !== "undefined" &&
  !!window.matchMedia?.(query).matches;

function useWebQuery(query: string) {
  const [on, setOn] = useState(() => matchesNow(query));
  useEffect(() => {
    if (Capacitor.isNativePlatform() || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, [query]);
  return on;
}

/**
 * Verdadeiro na versão web em tela larga (computador, tablet deitado no navegador). O app instalado
 * (Android) fica sempre com o layout do celular, mesmo num tablet. Decide o layout da partida.
 */
export function useWideWeb() {
  // Desde 21/12/2026 a web deitada usa o palco 800×450 ampliado (src/web/stage.ts) em todos os
  // tamanhos: o layout largo só vale onde o palco não entra (nunca, hoje: toda janela larga também
  // casa com SIDENAV_QUERY). Mantido para o dia em que o palco for desligado.
  const wide = useWebQuery(WIDE_QUERY);
  const stage = useWebQuery(SIDENAV_QUERY);
  return wide && !stage;
}

/** Verdadeiro quando as telas de menu usam o menu lateral (larga ou largo compacto). Só na web. */
export function useSideNavWeb() {
  return useWebQuery(SIDENAV_QUERY);
}

/**
 * Verdadeiro no "largo compacto": menu lateral numa janela baixa (até 540px de altura, como os
 * iframes 800×450 a 907×510 da CrazyGames). As telas mostram menos itens para caber sem rolar.
 */
export function useCompactWeb() {
  // No palco (src/web/stage.ts) a altura é sempre de 450 a 540 px do CSS: toda a web deitada é o
  // "largo compacto", só ampliada.
  return useSideNavWeb();
}
