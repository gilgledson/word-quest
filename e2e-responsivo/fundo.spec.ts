import { expect, test } from "./apoio/jogo";
import { abrirFase } from "./apoio/partida";

// Fora de 16:9 o palco é mais baixo que a janela: o cenário da partida tem de cobrir também a sobra.
for (const [w, h] of [
  [1024, 768],
  [1000, 900],
])
  test(`fundo da partida cobre a janela ${w}x${h}`, async ({ abrir }) => {
    const j = await abrir("playgama", { w, h, entrada: "toque" });
    await abrirFase(j);
    const cobre = () =>
      j.frame.evaluate(() => {
        const r = document
          .querySelector("html > .stage-scenery")
          ?.getBoundingClientRect();
        return r && [r.x, r.y, r.width, r.height].map(Math.round);
      });
    expect(await cobre()).toEqual([0, 0, w, h]);
    // Saindo da partida, o cenário dela vai junto.
    await j.$(".puzzle-page .back-button, header a").first().click();
    await expect(j.$(".app-home")).toBeVisible();
    expect(await cobre()).toBeUndefined();
  });

for (const [w, h] of [
  [1024, 768],
  [760, 570],
  [600, 700],
])
  test(`compra rápida fica acima de Livro e Loja ${w}x${h}`, async ({
    abrir,
  }) => {
    const j = await abrir("playgama", { w, h, entrada: "toque" });
    await abrirFase(j);
    await j.$(".quick-shop-button:not(.book-match-button)").click();
    await j.assentar();
    // No centro de cada botão, o elemento da frente é a janela ou o fundo escuro dela.
    const naFrente = await j.frame.evaluate(() =>
      [...document.querySelectorAll(".quick-shop-button")].map((b) => {
        const r = b.getBoundingClientRect();
        return !!document
          .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          ?.closest(".items-backdrop");
      }),
    );
    expect(naFrente).toEqual([true, true]);
  });
