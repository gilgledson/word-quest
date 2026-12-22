import { expect, test } from "@playwright/test";

/** Lado menor da primeira casa de letra do tabuleiro, em px da janela. */
const CELL = ".board [data-cell]";

// 22/12/2026: a página da Playgama abre o jogo num quadro de uns 585×344 num notebook, e o tabuleiro
// ficava com casas de 5px (layout do celular em pé sem altura).
for (const [width, height] of [
  [585, 344],
  [540, 340],
  [560, 460],
  [480, 300],
] as const)
  test(`computador, quadro ${width}×${height}: tabuleiro legível e controles na tela`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: false,
      hasTouch: false,
    });
    const page = await context.newPage();
    await page.goto("/play/vila-1?vs=facil");
    await expect(page.locator(CELL).first()).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/web-stage/);
    await expect
      .poll(async () => (await page.locator(CELL).first().boundingBox())!.width)
      .toBeGreaterThan(30);
    for (const sel of [".board", ".letter-bank", ".confirm-button"]) {
      const box = (await page.locator(sel).boundingBox())!;
      expect(box.x, sel).toBeGreaterThanOrEqual(0);
      expect(box.y, sel).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, sel).toBeLessThanOrEqual(width + 1);
      expect(box.y + box.height, sel).toBeLessThanOrEqual(height + 1);
    }
    await context.close();
  });

test("celular em pé com o teclado aberto não vira o palco", async ({
  page,
}) => {
  // Com toque, a janela encolhe na altura e fica mais larga que alta.
  await page.setViewportSize({ width: 412, height: 300 });
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveClass(/web-stage/);
});
