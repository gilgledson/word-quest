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

/**
 * Celular deitado (pedido do dono, 21/12/2026): 780×360, 844×390, 915×412… Abaixo de 440px de altura
 * o topo e a barra de baixo do celular em pé comiam quase a tela toda; agora o celular deitado (na
 * web e no app Android) usa o mesmo palco 800×450 da web, reduzido (src/web/stage.ts). Referências:
 * docs/referencias/celular-deitado/. Largura mínima de 600px deixa de fora celulares muito pequenos.
 */
export const PHONE_LANDSCAPE_QUERY =
  "(orientation: landscape) and (min-width: 600px) and (max-height: 439px)";

/**
 * Janela deitada estreita (22/12/2026): a página da Playgama abre o jogo num quadro de uns 585×344 num
 * notebook. Abaixo de 600px de largura valia a coluna do celular em pé, sem altura para o tabuleiro:
 * as casas ficavam com 5px. Agora entra o palco, reduzido.
 * Com toque, a partir de 500px e bem deitada: o teclado aberto num celular em pé deixa a janela mais
 * larga que alta, e ali o palco não pode entrar. Com mouse não há teclado na tela: vale desde 400px.
 */
export const SMALL_LANDSCAPE_QUERY =
  "(min-width: 500px) and (max-width: 599px) and (min-aspect-ratio: 4/3), " +
  "(pointer: fine) and (min-width: 400px) and (max-width: 599px) and (min-aspect-ratio: 6/5)";

/**
 * O palco e o layout largo usam `@container` e `:has()` (Chrome 105, Safari 16). Sem eles, o palco só
 * entra depois que src/web/legacyCss.ts refaz as folhas de estilo; se não der, fica a coluna do celular.
 */
let legacyReady = false;
export function setLegacyReady(ready: boolean) {
  legacyReady = ready;
}
export function modernLayout() {
  return (
    legacyReady ||
    typeof CSS === "undefined" ||
    !CSS.supports ||
    CSS.supports("container-type", "size")
  );
}

/**
 * Onde o palco vale, na web e no app: a tela deitada larga (SIDENAV_QUERY: computador, tablet) ou o
 * celular deitado. Desde 22/12/2026 o tablet deitado no app também usa o palco (pedido do dono: tablet
 * deitado); antes ele ficava com a coluna do celular no meio da tela.
 */
export function stageQuery() {
  if (!modernLayout()) return "not all";
  return `${SIDENAV_QUERY}, ${PHONE_LANDSCAPE_QUERY}, ${SMALL_LANDSCAPE_QUERY}`;
}

const stageNow = () =>
  typeof window !== "undefined" && !!window.matchMedia?.(stageQuery()).matches;

/** Verdadeiro enquanto o palco está ligado (web deitada ou celular deitado, também no app). */
export function useStage() {
  const [on, setOn] = useState(stageNow);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(stageQuery());
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);
  return on;
}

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
  const stage = useStage();
  return wide && !stage && modernLayout();
}

/**
 * Verdadeiro quando as telas de menu usam o menu lateral: no palco (web deitada e, desde 21/12/2026,
 * o celular deitado, também no app).
 */
export function useSideNavWeb() {
  return useStage();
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
