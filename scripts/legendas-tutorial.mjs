// Gera as legendas do vídeo "Como jogar" como PNG transparente (fonte Nunito do jogo).
// Uso: node scripts/legendas-tutorial.mjs <pt|es|en> <pasta-de-saída>
// Sai: <pasta>/legenda-1.png … legenda-7.png. As falas vêm de docs/video-tutorial/falas.json.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const [lang = "pt", out = "legendas"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const falas = JSON.parse(
  readFileSync(join(root, "docs/video-tutorial/falas.json"), "utf8"),
)[lang];
const font = readFileSync(
  join(
    root,
    "node_modules/@fontsource/nunito/files/nunito-latin-900-normal.woff2",
  ),
).toString("base64");

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [i, text] of falas.entries()) {
  // Falas 1 e 7: Lia em tela cheia, legenda larga embaixo. Falas 2–6: faixa ao lado do rosto.
  const wide = i === 0 || i === falas.length - 1;
  const width = wide ? 660 : 470;
  await page.setViewportSize({ width, height: 400 });
  await page.setContent(`<!doctype html><style>
    @font-face { font-family: N; src: url(data:font/woff2;base64,${font}); font-weight: 900; }
    html, body { margin: 0; background: transparent; }
    p { display: inline-block; box-sizing: border-box; width: ${width}px; margin: 0; padding: 14px 18px;
      border-radius: 20px; background: rgba(9, 34, 80, .86); color: #fff; font: 900 ${wide ? 34 : 29}px/1.22 N;
      text-align: ${wide ? "center" : "left"}; }
  </style><p>${text}</p>`);
  await page.evaluate(() => document.fonts.ready);
  await page
    .locator("p")
    .screenshot({
      path: join(out, `legenda-${i + 1}.png`),
      omitBackground: true,
    });
}
await browser.close();
console.log(`${falas.length} legendas em ${out}`);
