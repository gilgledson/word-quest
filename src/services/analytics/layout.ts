/**
 * Categoria de layout e tamanho da janela do jogo (sem dependências: usado também pelos testes do
 * Playwright). O tamanho vem da janela REAL do jogo — dentro do iframe do portal, é o iframe — e vai
 * em faixas de 10 px para não explodir a cardinalidade; os painéis usam `layout_category`.
 */
export type LayoutCategory =
  | "mobile_portrait"
  | "tablet_portrait"
  | "compact_landscape"
  | "tablet_landscape"
  | "desktop_landscape";

/**
 * Categoria de layout pelo tamanho da janela do jogo (px CSS):
 * - em pé (altura ≥ largura): até 599 de largura é celular; acima, tablet;
 * - deitado: altura < 500 é compacto (celular deitado, quadro pequeno de portal, 640×360);
 *   largura ≥ 1024 e altura ≥ 600 é desktop; o resto é tablet deitado.
 */
export function layoutCategory(width: number, height: number): LayoutCategory {
  if (height >= width)
    return width < 600 ? "mobile_portrait" : "tablet_portrait";
  if (height < 500) return "compact_landscape";
  if (width >= 1024 && height >= 600) return "desktop_landscape";
  return "tablet_landscape";
}

const bucket = (n: number) => Math.max(0, Math.floor(n / 10) * 10);

export function viewportContext(
  width = typeof window === "undefined" ? 0 : window.innerWidth,
  height = typeof window === "undefined" ? 0 : window.innerHeight,
) {
  return {
    layout_category: layoutCategory(width, height),
    orientation: height >= width ? "portrait" : "landscape",
    viewport_width: bucket(width),
    viewport_height: bucket(height),
  };
}
