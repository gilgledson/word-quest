import { stageQuery } from "../hooks/useWideWeb";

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
 *   780×360 fica com escala 0,8. Tablet deitado no app também entra (22/12/2026); em pé, nada muda.
 */
export const STAGE_W = 800;
export const STAGE_H = 450;
const STAGE_MAX_H = 540;

let zoom = 1;

/** Escala atual do palco (1 fora dele). Coordenadas da janela ÷ stageZoom() = px do CSS. */
export function stageZoom() {
  return zoom;
}

function apply(on: boolean) {
  const html = document.documentElement;
  const s = html.style;
  if (!on) {
    zoom = 1;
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
      "--stage-zoom",
    ])
      s.removeProperty(p);
    return;
  }
  const W = window.innerWidth;
  const H = window.innerHeight;
  zoom = Math.min(W / STAGE_W, H / STAGE_H);
  const w = W / zoom;
  const h = Math.min(H / zoom, STAGE_MAX_H);
  s.setProperty("zoom", String(zoom));
  s.setProperty("--stage-zoom", String(zoom));
  s.setProperty("--stage-w", `${w}px`);
  s.setProperty("--stage-h", `${h}px`);
  s.setProperty("--stage-top", `${(H / zoom - h) / 2}px`);
  s.setProperty("--stage-vw", `${w / 100}px`);
  s.setProperty("--stage-vh", `${h / 100}px`);
  s.setProperty("--stage-vmin", `${Math.min(w, h) / 100}px`);
  s.setProperty("--stage-vmax", `${Math.max(w, h) / 100}px`);
  html.classList.add("web-stage");
}

/** Liga o palco antes do primeiro desenho e o mantém ao redimensionar. */
export function initWebStage() {
  if (typeof window === "undefined") return;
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
