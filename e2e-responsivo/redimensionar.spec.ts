import { expect, test, type Jogo } from "./apoio/jogo";
import { conferirPartida } from "./apoio/medidas";
import { abrirFase, conferirGuia, tocarLetraGuiada } from "./apoio/partida";
import { nome, QUADRO_PLAYGAMA, type Tamanho } from "./apoio/tamanhos";

const mouse = (w: number, h: number): Tamanho => ({ w, h, entrada: "mouse" });

/** Tela cheia, painel lateral, janela estreita… e de volta ao tamanho do começo. */
const VOLTAS: [number, number][] = [
  [585, 344],
  [1280, 720],
  [390, 700],
  [760, 570],
  [600, 700],
  [1024, 768],
  [320, 568],
  [640, 360],
  [800, 450],
];

const estado = (j: Jogo) =>
  j.frame.evaluate(() => ({
    letras: [...document.querySelectorAll<HTMLElement>(".board .pending")]
      .map((c) => `${c.dataset.cell}=${c.innerText.trim()[0]}`)
      .sort(),
    banco: [...document.querySelectorAll<HTMLElement>("[data-tile]")].map(
      (t) => t.dataset.tile,
    ),
    pontos: [...document.querySelectorAll(".duelist-score strong")].map(
      (p) => p.textContent,
    ),
  }));

for (const alvo of ["playgama", "gamepix", "crazygames"] as const)
  test(`${alvo}: o quadro muda de tamanho no meio da jogada`, async ({
    abrir,
  }) => {
    test.setTimeout(60_000);
    const jogo = await abrir(alvo, mouse(800, 450));
    await abrirFase(jogo);
    const casaDoInicio = await conferirPartida(jogo, "antes de mudar");
    // Uma letra posta e ainda não confirmada: não pode se perder.
    await jogo.$("[data-tile]").first().click();
    await expect(jogo.$(".board .pending")).toHaveCount(1);
    const antes = await estado(jogo);
    for (const [w, h] of VOLTAS) {
      await jogo.redimensionar(w, h);
      await conferirPartida(jogo, "depois de mudar");
      expect(await estado(jogo), nome({ w, h })).toEqual(antes);
    }
    expect(await conferirPartida(jogo, "de volta"), "casa ao voltar").toBe(
      casaDoInicio,
    );
    // Os toques continuam caindo no lugar certo: a letra volta ao banco e outra entra.
    await jogo.$(".board .pending").click();
    await expect(jogo.$(".board .pending")).toHaveCount(0);
    await jogo.$("[data-tile]").nth(1).click();
    await expect(jogo.$(".board .pending")).toHaveCount(1);
  });

test("playgama: o tutorial acompanha o quadro", async ({ abrir }) => {
  test.setTimeout(60_000);
  const jogo = await abrir("playgama", mouse(800, 450), null);
  await jogo.$(".coach-go").click();
  for (const { w, h } of [QUADRO_PLAYGAMA, mouse(760, 570), mouse(1280, 720)]) {
    await jogo.redimensionar(w, h);
    await conferirGuia(jogo, "depois de mudar");
    await tocarLetraGuiada(jogo);
  }
});

test("playgama no celular: girar o aparelho e voltar", async ({ abrir }) => {
  const jogo = await abrir("playgama", { w: 390, h: 844, entrada: "toque" });
  await abrirFase(jogo);
  const casa = await conferirPartida(jogo, "em pé");
  await jogo.redimensionar(844, 390);
  await conferirPartida(jogo, "deitado");
  await jogo.redimensionar(390, 844);
  expect(await conferirPartida(jogo, "em pé de novo")).toBe(casa);
});
