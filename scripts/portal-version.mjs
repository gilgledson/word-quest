// Versão de um pacote de portal: a do app (versionName do Android) + quando foi gerado (UTC),
// ex.: 7.17.20261221-2005. Vai no nome do zip, no version.txt dentro dele e na tela de versão do
// jogo (BUNDLE_VERSION), para saber qual arquivo está no ar no portal.
import { readFileSync } from "node:fs";

const gradle = readFileSync(
  new URL("../android/app/build.gradle", import.meta.url),
  "utf8",
);
const app = gradle.match(/versionName\s+"([^"]+)"/)?.[1] ?? "0";
const stamp = new Date()
  .toISOString()
  .replace(/[-:]/g, "")
  .replace("T", "-")
  .slice(0, 13);
process.stdout.write(`${app}.${stamp}`);
