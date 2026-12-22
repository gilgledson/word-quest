import { modernLayout, setLegacyReady, stageQuery } from "../hooks/useWideWeb";
import type { Size } from "./legacyCss";

/**
 * Palco da web deitada (pedido do dono, 21/12/2026): de 780×440 para cima, na web, o jogo é desenhado
 * num palco do tamanho do iframe 800×450 da CrazyGames e ampliado por igual (`zoom` no <html>), com
 * escala = min(largura/800, altura/450). Assim 1920×1080 fica igual ao 800×450, só maior.
 *
 * - O <body> vira o container `vp` (stage.css); as media queries de tamanho ganham uma cópia
 *   `@container vp` no build (scripts/postcss-web-stage.mjs) e leem o palco, não a janela.
 * - `--stage-vw/--stage-vh` substituem vw/vh/dvh no palco.
 * - Fora de 16:9 a largura do palco acompanha a janela; a altura fica entre 450 e 540 (o layout
 *   baixo) e a sobra é preenchida pelo fundo.
 * - Celular deitado (web e app, até 439px de altura) também entra, com o palco reduzido (zoom < 1):
 *   780×360 fica com escala 0,8. O quadro pequeno da página da Playgama (585×344) também.
 *   Tablet deitado no app também entra (22/12/2026); em pé, nada muda.
 */
export const STAGE_W = 800;
export const STAGE_H = 450;
const STAGE_MAX_H = 540;

let zoom = 1;
/** Só em navegador antigo: avisa o tamanho do palco a quem refaz o `@container` (legacyCss.ts). */
let onStage: ((size: Size | null) => void) | undefined;

/**
 * Até o Chrome 127, `getBoundingClientRect()` devolvia a medida já dividida pelo `zoom`, enquanto o
 * toque e a janela vêm sem dividir: balões do tutorial, voo e arrasto das letras saíam do lugar no
 * palco. Lá, a medida volta a ser em px da janela, como nos navegadores atuais.
 */
const zoomOf = (start: Element) => {
  let k = 1;
  for (let el: Element | null = start; el; el = el.parentElement)
    k *= parseFloat(getComputedStyle(el).getPropertyValue("zoom")) || 1;
  return k;
};
let rectsChecked = false;
function fixOldZoomRects() {
  if (rectsChecked || Math.abs(zoom - 1) < 0.02) return;
  rectsChecked = true;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;width:100px";
  document.documentElement.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  if (Math.abs(width - 100) > 0.5) return;
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const r = original.call(this);
    if (zoom === 1 || !this.isConnected) return r;
    const k = zoomOf(this);
    return new DOMRect(r.x * k, r.y * k, r.width * k, r.height * k);
  };
}

/** Escala atual do palco (1 fora dele). Coordenadas da janela ÷ stageZoom() = px do CSS. */
export function stageZoom() {
  return zoom;
}

/** Recorte da câmera nos lados (celular deitado), em px da janela. */
export function sideInsets() {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)";
  document.documentElement.append(probe);
  const c = getComputedStyle(probe);
  // O zoom do <html> não muda o valor calculado de env().
  const r = {
    left: parseFloat(c.paddingLeft) || 0,
    right: parseFloat(c.paddingRight) || 0,
  };
  probe.remove();
  return r;
}

function apply(on: boolean) {
  const html = document.documentElement;
  const s = html.style;
  if (!on) {
    zoom = 1;
    onStage?.(null);
    html.classList.remove("web-stage");
    for (const p of [
      "zoom",
      "--stage-vw",
      "--stage-vh",
      "--stage-vmin",
      "--stage-vmax",
      "--stage-w",
      "--stage-h",
      "--stage-top",
      "--stage-left",
      "--stage-zoom",
    ])
      s.removeProperty(p);
    return;
  }
  // O palco desvia da câmera: ela cobria o menu lateral e o botão de voltar.
  const side = sideInsets();
  const W = window.innerWidth - side.left - side.right;
  const H = window.innerHeight;
  zoom = Math.min(W / STAGE_W, H / STAGE_H);
  const w = W / zoom;
  const h = Math.min(H / zoom, STAGE_MAX_H);
  s.setProperty("zoom", String(zoom));
  s.setProperty("--stage-zoom", String(zoom));
  s.setProperty("--stage-w", `${w}px`);
  s.setProperty("--stage-h", `${h}px`);
  s.setProperty("--stage-top", `${(H / zoom - h) / 2}px`);
  s.setProperty("--stage-left", `${side.left / zoom}px`);
  s.setProperty("--stage-vw", `${w / 100}px`);
  s.setProperty("--stage-vh", `${h / 100}px`);
  s.setProperty("--stage-vmin", `${Math.min(w, h) / 100}px`);
  s.setProperty("--stage-vmax", `${Math.max(w, h) / 100}px`);
  onStage?.({ w, h });
  html.classList.add("web-stage");
  fixOldZoomRects();
}

/** Liga o palco antes do primeiro desenho e o mantém ao redimensionar. */
export async function initWebStage() {
  if (typeof window === "undefined") return;
  if (!modernLayout() && CSS.supports("selector(:where(a))")) {
    try {
      const legacy = await import("./legacyCss");
      await legacy.startLegacyCss();
      onStage = legacy.setLegacyStage;
      setLegacyReady(true);
    } catch {
      // Sem o suplemento, o navegador antigo fica na coluna do celular.
    }
  }
  const mq = window.matchMedia?.(stageQuery());
  if (!mq) return;
  let last = { w: 0, h: 0 };
  const update = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    // Teclado aberto (mesma largura, altura menor, campo de texto em foco): mantém a escala, senão o
    // palco encolheria a cada letra no celular deitado. O teclado cobre o fim da tela, como antes.
    const typing =
      zoom !== 1 &&
      W === last.w &&
      H < last.h &&
      document.activeElement?.matches?.("input, textarea, [contenteditable]");
    if (typing) return;
    last = { w: W, h: H };
    apply(mq.matches);
  };
  update();
  window.addEventListener("resize", update);
  mq.addEventListener?.("change", update);
  // Virar de um lado deitado para o outro não muda o tamanho da janela, só o lado da câmera; e o
  // Android entrega a medida do recorte um pouco depois do giro.
  // Safari antigo não tem screen.orientation: o `?.` só deixa de ouvir.
  // oxlint-disable-next-line compat/compat
  window.screen?.orientation?.addEventListener?.("change", () => {
    update();
    setTimeout(update, 400);
  });
}

/**
 * Leva um ponto da janela (clientX/Y, getBoundingClientRect) para px do CSS do palco: o que se põe
 * em `left/top/translate` de um elemento fixo (o <body> do palco é o bloco de contenção deles).
 * Fora do palco devolve o mesmo ponto.
 */
export function toStage(x: number, y: number) {
  if (zoom === 1) return { x, y };
  const b = document.body.getBoundingClientRect();
  return { x: (x - b.left) / zoom, y: (y - b.top) / zoom };
}

/** `getBoundingClientRect()` em px do CSS do palco (igual ao original fora do palco). */
export function stageRect(el: Element): DOMRect {
  const r = el.getBoundingClientRect();
  if (zoom === 1) return r;
  const p = toStage(r.left, r.top);
  return new DOMRect(p.x, p.y, r.width / zoom, r.height / zoom);
}

/** Tamanho da área visível em px do CSS do palco (a janela, fora dele). */
export function stageSize() {
  if (zoom === 1) return { w: window.innerWidth, h: window.innerHeight };
  const b = document.body.getBoundingClientRect();
  return { w: b.width / zoom, h: b.height / zoom };
}
