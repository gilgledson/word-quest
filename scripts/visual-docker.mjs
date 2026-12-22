// Testes visuais no contêiner Linux do Playwright, o mesmo do CI (as letras saem iguais às das
// referências). Os pacotes precisam estar prontos: npm run build:responsivo.
//
//   npm run test:visual                    compara com e2e-responsivo/referencias
//   npm run test:visual:atualizar          regrava só as imagens que mudaram
//   npm run test:visual -- -g "partida"    só alguns testes
import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const { version } = JSON.parse(
  readFileSync(
    new URL("../node_modules/@playwright/test/package.json", import.meta.url),
    "utf8",
  ),
);
const pedido = process.argv.slice(2);
const { status, error } = spawnSync(
  "docker",
  [
    "run",
    "--rm",
    "--init",
    "--ipc=host",
    ...(process.getuid
      ? ["--user", `${process.getuid()}:${process.getgid()}`]
      : []),
    "-e",
    "HOME=/tmp",
    "-e",
    "PASTA_RESPONSIVO=visual",
    // Outro pacote da Playgama para comparar (pasta dentro do projeto, caminho relativo).
    "-e",
    "DIR_PLAYGAMA",
    "-v",
    `${realpathSync(raiz)}:/jogo`,
    "-w",
    "/jogo",
    `mcr.microsoft.com/playwright:v${version}-noble`,
    "node",
    "node_modules/@playwright/test/cli.js",
    "test",
    "-c",
    "playwright.responsivo.config.ts",
    "--project=visual",
    ...pedido,
  ],
  { stdio: "inherit" },
);
if (error) {
  console.error(
    `Não deu para usar o Docker (${error.message}). Abra o Docker e tente de novo.`,
  );
  process.exit(1);
}
process.exit(status ?? 1);
