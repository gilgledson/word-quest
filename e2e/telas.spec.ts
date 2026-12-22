import { expect, test } from "@playwright/test";

test("páginas secundárias: cabeçalho numa linha só e sem rolagem lateral", async ({
  page,
}) => {
  for (const path of ["/casual", "/daily", "/profile"]) {
    await page.goto(path);
    await expect(page.locator("header .brand")).toBeVisible();
    const tops = await page.evaluate(() =>
      [...document.querySelectorAll("header > *")].map((e) =>
        Math.round(
          e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2,
        ),
      ),
    );
    // Logo, carteira e botão de som alinhados na mesma linha.
    expect(Math.max(...tops) - Math.min(...tops), path).toBeLessThan(12);
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowX, path).toBeLessThanOrEqual(0);
  }
});

test("mapa de fases saiu: /map não abre mais o mapa", async ({ page }) => {
  // Sem mapa, a rota antiga cai na tela inicial (que pode abrir a fase 1 para o novato).
  for (const path of ["/map", "/map/floresta"]) {
    await page.goto(path);
    await expect(page).not.toHaveURL(/\/map/);
  }
});

test("perfil mostra o progresso e as conquistas", async ({ page }) => {
  await page.goto("/profile");
  const box = page.getByLabel("Seu progresso");
  await expect(box).toContainText("Fases");
  await expect(box).toContainText("0/50");
  // Sem progresso, nenhuma conquista está pronta: a lista mostra metas e prêmios.
  await page.getByRole("tab", { name: "Conquistas" }).click();
  const list = page.getByLabel("Conquistas", { exact: true });
  await expect(list).toContainText("O primeiro passo");
  await expect(list.getByRole("button", { name: /^Resgatar/ })).toHaveCount(0);
});

test("loja na web deitada: a lista rola até o último avatar", async ({
  browser,
}) => {
  // Menor tamanho da CrazyGames: a página não rola, então a lista precisa rolar sozinha.
  const context = await browser.newContext({
    viewport: { width: 800, height: 450 },
    isMobile: false,
    hasTouch: false,
    locale: "pt-BR",
  });
  const page = await context.newPage();
  await page.goto("/loja");
  await page.getByRole("tab", { name: "Avatares" }).click();
  const last = page.locator(".frames-item").last();
  await expect(last).toBeAttached();
  await expect(last).not.toBeInViewport();
  await page.locator(".frames-item").first().hover();
  await page.mouse.wheel(0, 5000);
  await expect(last).toBeInViewport({ ratio: 0.9 });
  await context.close();
});
