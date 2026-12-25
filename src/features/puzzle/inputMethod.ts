/**
 * Forma de jogar de cada partida: como as letras entraram no tabuleiro. No computador dá para
 * tocar (clicar) na peça, arrastar, clicar na casa da palavra guiada ou digitar; o evento
 * `input_method` diz qual o jogador escolheu (25/12/2026: o dono quis saber quem prefere o teclado).
 */
export type InputVia = "tap" | "drag" | "cell" | "key";

export const NO_INPUT: Readonly<Record<InputVia, number>> = {
  tap: 0,
  drag: 0,
  cell: 0,
  key: 0,
};

/** A partir desta fatia uma forma é "a" forma da partida; abaixo, ela foi `mixed`. */
const MAIN_SHARE = 0.7;

/**
 * Parâmetros do evento: `input` (forma principal ou `mixed`), as contagens e o tipo de ponteiro
 * (`mouse` no computador, `touch` no celular). `undefined` sem nenhuma letra posta.
 */
export function inputSummary(
  counts: Readonly<Record<InputVia, number>>,
  pointer: "mouse" | "touch",
) {
  const total = counts.tap + counts.drag + counts.cell + counts.key;
  if (!total) return undefined;
  const [top, n] = (Object.entries(counts) as [InputVia, number][]).reduce(
    (best, cur) => (cur[1] > best[1] ? cur : best),
  );
  return {
    input: n / total >= MAIN_SHARE ? top : "mixed",
    pointer,
    letters: total,
    key_letters: counts.key,
    tap_letters: counts.tap,
    drag_letters: counts.drag,
    cell_letters: counts.cell,
  };
}

/** Mouse ou trackpad (computador) contra dedo. */
export const pointerKind = (): "mouse" | "touch" =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(pointer: fine)").matches
    ? "mouse"
    : "touch";
