import { defineConfig } from "@playwright/test";

/**
 * Responsividade e regressão visual dos pacotes PRONTOS (site e portais), com o jogo num iframe.
 * Como rodar e revisar as imagens: docs/testes-responsivos.md. As mecânicas do jogo ficam em e2e/.
 */
const PORTA = Number(process.env.PORTA_RESPONSIVO ?? 4180);
const CI = !!process.env.CI;
/** Layout e visual podem rodar ao mesmo tempo: cada um limpa só a própria pasta. */
const PASTA = process.env.PASTA_RESPONSIVO ?? "responsivo";

export default defineConfig({
  testDir: "e2e-responsivo",
  outputDir: `test-results/${PASTA}`,
  fullyParallel: true,
  forbidOnly: CI,
  // Uma nova tentativa só no CI: o teste que passa na segunda aparece como "flaky" no relatório.
  retries: CI ? 1 : 0,
  workers: CI ? 4 : undefined,
  timeout: 45_000,
  reporter: CI
    ? [["github"], ["blob"]]
    : [
        ["list"],
        ["html", { outputFolder: `playwright-report/${PASTA}`, open: "never" }],
      ],
  expect: {
    timeout: 8_000,
    toHaveScreenshot: {
      animations: "disabled",
      caret: "hide",
      scale: "css",
      stylePath: "e2e-responsivo/apoio/captura.css",
      // Folga só para o serrilhado das letras; uma casa do tabuleiro fora do lugar já passa disso.
      maxDiffPixelRatio: 0.002,
    },
  },
  // Uma referência por tela e tamanho, sem o sistema no nome: todas nascem no mesmo contêiner Linux.
  snapshotPathTemplate: "e2e-responsivo/referencias/{arg}{ext}",
  // Referência que falta é erro (senão o CI criaria uma nova e passaria).
  updateSnapshots: "none",
  use: {
    actionTimeout: 8_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "layout", testIgnore: "visual.spec.ts" },
    { name: "visual", testMatch: "visual.spec.ts" },
  ],
  webServer: {
    command: "node e2e-responsivo/apoio/servidor.mjs",
    url: `http://localhost:${PORTA}`,
    // Nunca aproveita um servidor aberto: poderia ser o de outra cópia do projeto.
    reuseExistingServer: false,
  },
});
