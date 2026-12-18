import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { buildDawg } from "../src/game/builder/dawg";

/**
 * Construtor de Palavras de ponta a ponta no celular (360×800): o tutorial com ARRASTAR e SOLTAR de
 * verdade, a prévia, o rival e o fim quando o saco esvazia. O dicionário vem de uma lista pequena
 * servida no lugar do Hosting (o arquivo real não fica no git).
 */
const WORDS = [
  "AMOR",
  "AMORA",
  "AS",
  "CAS",
  "CASA",
  "CASAS",
  "RATO",
  "RATOS",
  "SOL",
  "OS",
];
const data = Buffer.from(buildDawg([...WORDS].sort()).buffer);
const sum = crypto.createHash("sha256").update(data).digest("hex");
const version = `pt-${sum.slice(0, 12)}`;

async function serveDictionary(page: Page) {
  await page.route("**/dict/pt/manifest.json", (route) =>
    route.fulfill({
      json: {
        lang: "pt",
        version,
        sha256: sum,
        bytes: data.length,
        words: WORDS.length,
        url: `/dict/pt/${version}.dawg`,
      },
    }),
  );
  await page.route(`**/dict/pt/${version}.dawg`, (route) =>
    route.fulfill({ body: data, contentType: "application/octet-stream" }),
  );
}
const centre = async (page: Page, selector: string) => {
  const b = (await page.locator(selector).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
async function drag(page: Page, letter: string, cell: string) {
  // a mão se reorganiza depois de cada peça solta: mede a posição só depois disso
  await page.waitForTimeout(150);
  const from = await centre(
    page,
    `.wb-rack button[aria-label="${letter}"] >> nth=0`,
  );
  const to = await centre(page, `[data-cell="${cell}"]`);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(`[data-cell="${cell}"]`)).toContainText(letter);
}

test("tutorial do Construtor: arrastar, prévia, rival e fim com o saco vazio", async ({
  page,
}) => {
  await serveDictionary(page);
  await page.addInitScript(() =>
    localStorage.setItem("wordquest.builder", "1"),
  );
  // primeira vez no Construtor: abrir o Casual leva ao tutorial
  await page.goto("/construtor");
  await expect(page).toHaveURL(/\/construtor\/tutorial\?depois=%2Fconstrutor/);
  await expect(page.locator(".wb-board .cell")).toHaveCount(49);
  await expect(
    page.getByRole("status", { name: /Saco de letras: 9 de 24/ }),
  ).toBeVisible();

  // tutorial guiado (o balão das Palavras Cruzadas): primeiro a letra do centro, depois a palavra
  await expect(page.locator(".coach-bubble")).toContainText(
    "Este é o A do centro",
  );
  await page.getByRole("button", { name: "Entendi" }).click();
  await expect(page.locator(".coach-bubble")).toContainText("0 de 3 letras");
  await drag(page, "C", "3,2");
  await drag(page, "S", "3,4");
  await drag(page, "A", "3,5");
  await expect(page.locator(".wb-preview.ok")).toContainText("CASA");
  await expect(page.locator(".coach-bubble")).toContainText("+6 pontos");
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.locator(".wb-tip")).toContainText("2/4");

  // o rival liga AMOR no A do centro
  await expect(page.locator(".wb-last")).toContainText("AMOR", {
    timeout: 8000,
  });
  // a mão foi reposta; o balão mostra as letras do rival antes da segunda palavra
  await expect(page.locator(".wb-rack button")).toHaveCount(7);
  await expect(page.locator(".coach-bubble")).toContainText(
    "Use as letras do rival",
  );
  await page.getByRole("button", { name: "Entendi" }).click();
  await page.waitForTimeout(400);
  await drag(page, "A", "6,4");
  await drag(page, "T", "6,5");
  await drag(page, "O", "6,6");
  await expect(page.locator(".wb-preview.ok")).toContainText("+12");
  await page.getByRole("button", { name: "Confirmar" }).click();

  // o saco esvazia: fim do tutorial com o resultado de sempre
  await expect(page.locator(".result-ribbon")).toBeVisible({ timeout: 8000 });
  await expect(page.locator(".wb-result-stats")).toContainText("RATO");
  // terminado o tutorial, "Continuar" leva aonde o jogador ia (o Casual do Construtor)
  await page.getByRole("link", { name: "Continuar" }).click();
  await expect(page.getByRole("button", { name: "Começar" })).toBeVisible();
});
