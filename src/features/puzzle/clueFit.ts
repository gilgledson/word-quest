/**
 * Tamanho da letra de cada pista na grade (revisão visual de 30/11/2026): as pistas eram de ~10 px
 * no celular. Agora cada pista usa o maior tamanho (até `base`) em que a palavra mais longa cabe
 * inteira na largura da casa e as linhas cabem na altura; só as pistas longas encolhem, e nunca
 * uma palavra é partida no meio por falta de espaço.
 */

/** Largura de um texto em px a 100 px na fonte das pistas (Nunito 900); medida uma vez por texto. */
const widths = new Map<string, number>();
let ctx: CanvasRenderingContext2D | null | undefined;
function width100(text: string) {
  const known = widths.get(text);
  if (known !== undefined) return known;
  if (ctx === undefined) {
    try {
      // O jsdom (testes) não desenha: nem tenta, para não sujar o log.
      ctx = /jsdom/i.test(navigator.userAgent)
        ? null
        : document.createElement("canvas").getContext("2d");
      if (ctx)
        ctx.font = '900 100px Nunito, "Arial Rounded MT Bold", sans-serif';
    } catch {
      ctx = null;
    }
  }
  // Sem canvas (testes): média da fonte medida no jogo, ~0,6 da altura por letra.
  const w = ctx ? ctx.measureText(text).width : text.length * 60;
  // Antes da fonte do jogo carregar, a medida é da fonte reserva: vale agora, mas não fica guardada.
  let ready = true;
  try {
    ready = !ctx || document.fonts.check("900 12px Nunito");
  } catch {
    /* Sem a API de fontes: guarda assim mesmo. */
  }
  if (ready) widths.set(text, w);
  return w;
}

/** Quantas linhas o texto ocupa em `avail` px de largura, com a letra em `fs` px. */
function lines(words: string[], fs: number, avail: number) {
  const space = (width100(" ") * fs) / 100;
  let count = 1;
  let line = 0;
  for (const word of words) {
    const w = (width100(word) * fs) / 100;
    if (line > 0 && line + space + w > avail) {
      count++;
      line = w;
    } else line += (line > 0 ? space : 0) + w;
  }
  return count;
}

/**
 * Maior tamanho de letra (de `base` até `min`, em passos de 0,5 px) em que a pista cabe numa área
 * de `w` × `h` px com `lineHeight`. Sem tamanho que caiba, devolve `min`.
 */
export function clueFontSize(
  text: string,
  w: number,
  h: number,
  base: number,
  min = 7,
  lineHeight = 1.05,
) {
  const words = text.split(/\s+/).filter(Boolean);
  for (let fs = base; fs > min; fs -= 0.5) {
    const fitsWidth = words.every((word) => (width100(word) * fs) / 100 <= w);
    if (fitsWidth && lines(words, fs, w) * fs * lineHeight <= h)
      return Math.round(fs * 10) / 10;
  }
  return min;
}
