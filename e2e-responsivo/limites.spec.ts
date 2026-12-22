import { expect, test } from "./apoio/jogo";
import { conferirPartida } from "./apoio/medidas";
import { abrirFase } from "./apoio/partida";
import type { Entrada } from "./apoio/tamanhos";

/**
 * Cada limite responsivo, nos dois lados: um pixel não pode desmontar a tela. Foi o defeito da
 * Playgama: em 600×344 a casa desta fase tinha 37px e, em 599×344, 1px.
 *
 * Ao mudar um limite no código, mude aqui também:
 *  - palco (src/hooks/useWideWeb.ts): SIDENAV_QUERY 780×440, PHONE_LANDSCAPE_QUERY 600 e 439,
 *    SMALL_LANDSCAPE_QUERY 400/500/599 e proporções 6/5 e 4/3;
 *  - janelas médias (side-panel.css): 600, 750 e 779,98 de largura, 440 de altura e a virada em pé/deitada;
 *  - CSS (src/app/styles): larguras 340 a 410 e alturas 540 a 880.
 */
const LARGURA = "largura";
const ALTURA = "altura";
type Limite = [
  eixo: typeof LARGURA | typeof ALTURA,
  de: number,
  ate: number,
  outro: number,
  entrada: Entrada,
];
const LIMITES: Limite[] = [
  // Palco
  [LARGURA, 599, 600, 344, "mouse"],
  [LARGURA, 599, 600, 360, "toque"],
  [LARGURA, 499, 500, 300, "mouse"],
  [LARGURA, 779, 780, 460, "mouse"],
  [LARGURA, 999, 1000, 600, "mouse"],
  [ALTURA, 439, 440, 800, "mouse"],
  [ALTURA, 540, 541, 960, "mouse"],
  // Janelas médias (src/app/styles/side-panel.css)
  [LARGURA, 779, 780, 570, "mouse"],
  [LARGURA, 749, 750, 540, "mouse"],
  [LARGURA, 599, 600, 700, "mouse"],
  [ALTURA, 439, 440, 700, "mouse"],
  [ALTURA, 540, 541, 720, "mouse"],
  [ALTURA, 700, 701, 700, "mouse"],
  // …e as proporções em que o desenho troca: 3/2 deitada, 4/5 em pé.
  [LARGURA, 679, 680, 480, "mouse"],
  [LARGURA, 719, 720, 480, "mouse"],
  [ALTURA, 750, 751, 600, "mouse"],
  [LARGURA, 799, 800, 1000, "toque"],
  // Celular em pé: larguras
  [LARGURA, 340, 341, 600, "toque"],
  [LARGURA, 359, 360, 700, "toque"],
  [LARGURA, 374, 375, 667, "toque"],
  [LARGURA, 380, 381, 740, "toque"],
  [LARGURA, 400, 401, 800, "toque"],
  [LARGURA, 410, 411, 860, "toque"],
  // Celular em pé: alturas
  [ALTURA, 560, 561, 360, "toque"],
  [ALTURA, 580, 581, 360, "toque"],
  [ALTURA, 600, 601, 360, "toque"],
  [ALTURA, 620, 621, 360, "toque"],
  [ALTURA, 650, 651, 360, "toque"],
  [ALTURA, 680, 681, 360, "toque"],
  [ALTURA, 700, 701, 360, "toque"],
  [ALTURA, 720, 721, 360, "toque"],
  [ALTURA, 760, 761, 390, "toque"],
  [ALTURA, 860, 861, 390, "toque"],
  [ALTURA, 880, 881, 390, "toque"],
];
/** Um pixel a mais ou a menos muda a casa em no máximo 25%. */
const SALTO = 0.25;

for (const [eixo, de, ate, outro, entrada] of LIMITES) {
  const quadro = (n: number) =>
    eixo === LARGURA ? { w: n, h: outro } : { w: outro, h: n };
  test(`${eixo} ${de}|${ate} (${eixo === LARGURA ? "altura" : "largura"} ${outro}, ${entrada})`, async ({
    abrir,
  }) => {
    const jogo = await abrir("playgama", { ...quadro(de), entrada });
    await abrirFase(jogo);
    const antes = await conferirPartida(jogo, "antes do limite");
    const { w, h } = quadro(ate);
    await jogo.redimensionar(w, h);
    const depois = await conferirPartida(jogo, "depois do limite");
    expect(
      Math.abs(antes - depois) / Math.max(antes, depois),
      `casas de ${antes}px viram ${depois}px por causa de 1px`,
    ).toBeLessThanOrEqual(SALTO);
  });
}

// Portais escolhem o quadro conforme a janela do jogador: passa por todos os tamanhos, não só os comuns.
for (const [proporcao, nome] of [
  [585 / 344, "quadro da Playgama"],
  [16 / 9, "16:9"],
  [4 / 3, "4:3"],
] as const)
  test(`varredura de larguras, ${nome}`, async ({ abrir }) => {
    test.setTimeout(90_000);
    const quadro = (w: number) => ({ w, h: Math.round(w / proporcao) });
    const jogo = await abrir("playgama", { ...quadro(520), entrada: "mouse" });
    await abrirFase(jogo);
    for (let w = 520; w <= 1000; w += 40) {
      await jogo.redimensionar(quadro(w).w, quadro(w).h);
      await conferirPartida(jogo, "varredura");
    }
  });
