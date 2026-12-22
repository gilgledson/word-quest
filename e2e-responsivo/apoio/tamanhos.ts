/** Dedo (celular: quadro ocupa a tela toda) ou mouse (computador: quadro no meio da página). */
export type Entrada = "toque" | "mouse";
export interface Tamanho {
  w: number;
  h: number;
  entrada: Entrada;
}

const t = (w: number, h: number, entrada: Entrada): Tamanho => ({
  w,
  h,
  entrada,
});

/** As resoluções pedidas para as telas principais. */
export const RESOLUCOES: Tamanho[] = [
  t(320, 568, "toque"),
  t(360, 800, "toque"),
  t(390, 844, "toque"),
  t(640, 360, "toque"),
  t(768, 432, "mouse"),
  t(800, 450, "mouse"),
  t(960, 540, "mouse"),
  t(1024, 576, "mouse"),
  t(1024, 768, "mouse"),
  t(1280, 720, "mouse"),
  t(1366, 768, "mouse"),
  t(1920, 1080, "mouse"),
];

/**
 * Janelas médias, fora do palco (src/app/styles/side-panel.css): deitadas com o painel à direita e em pé
 * com o painel embaixo do tabuleiro.
 */
export const MEDIAS: Tamanho[] = [
  t(640, 480, "mouse"),
  t(700, 440, "mouse"),
  t(720, 540, "mouse"),
  t(760, 570, "mouse"),
  t(779, 675, "mouse"),
  t(600, 700, "mouse"),
  t(768, 1024, "toque"),
];

/**
 * O quadro real da Playgama num notebook (22/12/2026): foi nele que o tabuleiro saiu com casas de 5px.
 * Não está na lista das resoluções comuns, por isso o defeito passou.
 */
export const QUADRO_PLAYGAMA = t(585, 344, "mouse");

export const nome = ({ w, h }: Pick<Tamanho, "w" | "h">) => `${w}x${h}`;
