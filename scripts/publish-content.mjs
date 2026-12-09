// Publica o conteúdo do jogo (fases, variantes, temas, mundos e rivais) sem atualizar o app.
//
// Uso:
//   node scripts/publish-content.mjs            # monta e confere, sem publicar
//   node scripts/publish-content.mjs --deploy   # confere e publica (precisa de `npx firebase-tools login`)
//   [--version N]                               # força o número da versão (padrão: a publicada + 1)
//   [--lang en]                                 # conteúdo em inglês: src/data/en → /content-en
//
// O app baixa do Hosting, em partes comprimidas, só o que mudou (content/hosting/c/<idioma>); o banco
// (/content, /content-<idioma>) continua recebendo o conteúdo inteiro para os apps antigos.
//
// O conteúdo sai dos mesmos arquivos que vão dentro do app (src/data/*.json). Imagens novas ficam em
// content/hosting/art/... e são citadas pelo endereço https://wordquest-online.web.app/art/...
// Nada é publicado se a conferência falhar: validação do app, cada grade jogada até o fim e cada
// imagem do servidor presente em content/hosting.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { keepLiveApp } from "./lib/live-app.mjs";
import { LANG, appData } from "./lib/lang.mjs";
// O Node roda TypeScript direto: as mesmas partes e impressões digitais que o app confere.
import {
  partFile,
  partHash,
  partsDir,
  splitContent,
} from "../src/content/parts.ts";

const root = path.resolve(
  path.dirname(
    new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
  ),
  "..",
);
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const PROJECT = "wordquest-online";
const DATABASE = "https://wordquest-online-default-rtdb.firebaseio.com";
const HOST = "https://wordquest-online.web.app/";
const read = (file) =>
  JSON.parse(fs.readFileSync(path.join(appData, file), "utf8"));
/** Nó do banco de cada idioma: o português no `content` de sempre, os outros em `content-<idioma>`. */
const NODE = LANG === "pt" ? "content" : `content-${LANG}`;
const fail = (message) => {
  console.error(`\n✗ ${message}`);
  process.exit(1);
};

// 1. Versão: a publicada + 1 (ou a pedida).
let published = 0;
try {
  const res = await fetch(`${DATABASE}/${NODE}/version.json`);
  if (res.ok) published = Number((await res.json()) ?? 0);
} catch {
  if (flag("deploy")) fail("Sem acesso ao banco para ler a versão publicada.");
}
const version = Number(option("version") ?? published + 1);
if (!Number.isInteger(version) || version <= published)
  fail(`Versão ${version} precisa ser maior que a publicada (${published}).`);

// 2. Conteúdo, dos arquivos do app.
const content = {
  schema: 1,
  version,
  catalog: {
    worlds: read("worlds.json"),
    levels: read("levels.json"),
    variants: read("level-variants.json"),
    casual: read("casual.json").themes,
  },
  cast: read("opponents.json"),
};
const build = path.join(root, "content", "build");
fs.mkdirSync(build, { recursive: true });
const contentFile = path.join(build, `${NODE}.json`);
fs.writeFileSync(contentFile, JSON.stringify(content));

// 3. Imagens do servidor citadas: cada uma precisa existir em content/hosting.
const moods = ["neutral", "thinking", "happy", "angry", "sad", "surprised"];
const images = [
  ...content.catalog.worlds.map((w) => w.art),
  ...content.catalog.casual.flatMap((t) => (t.art ? [t.art] : [])),
  ...content.cast.opponents.flatMap((o) =>
    o.art ? moods.map((m) => `${o.art}-${m}.webp`) : [],
  ),
].filter((u) => u.startsWith("https://"));
const missing = images.filter(
  (u) =>
    !u.startsWith(HOST) ||
    !fs.existsSync(path.join(root, "content", "hosting", u.slice(HOST.length))),
);
if (missing.length)
  fail(`Imagens fora de content/hosting:\n  ${missing.join("\n  ")}`);

// 4. Conferência completa (a mesma validação do aparelho + cada grade jogada até o fim).
console.log(
  `Conferindo o conteúdo ${version} [${LANG}] (${images.length} imagens do servidor)…`,
);
try {
  execFileSync(
    "npx",
    [
      "vitest",
      "run",
      "src/tests/publicacao.test.ts",
      "src/tests/filtro-palavras.test.ts",
      "--reporter=dot",
    ],
    {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, CONTENT_FILE: contentFile, CONTENT_LANG: LANG },
    },
  );
} catch {
  fail("A conferência falhou: nada foi publicado.");
}
const kb = Math.round(fs.statSync(contentFile).size / 1024);
console.log(`✓ Conteúdo ${version} conferido (${kb} KB).`);

// 5. Partes para o Hosting (comprimidas por ele): o app baixa só as que mudaram (src/content/parts.ts).
const partsRoot = path.join(root, "content", "hosting");
const writeParts = async () => {
  const dir = path.join(partsRoot, partsDir(LANG));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const parts = splitContent(content);
  const manifest = { schema: content.schema, version, parts: [] };
  for (const [id, data] of parts) {
    const hash = await partHash(data);
    manifest.parts.push([id, hash]);
    fs.writeFileSync(path.join(dir, partFile(id, hash)), JSON.stringify(data));
  }
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  return parts.length;
};
/**
 * O deploy do Hosting troca o site inteiro: as partes dos outros idiomas vão junto, baixadas do que
 * está no ar quando não estão nesta máquina (sem isso, o outro idioma voltaria para o banco).
 */
const keepOtherLangs = async () => {
  for (const other of ["pt", "es", "en"].filter((l) => l !== LANG)) {
    const dir = path.join(partsRoot, partsDir(other));
    const res = await fetch(`${HOST}${partsDir(other)}/manifest.json`);
    if (res.status === 404) continue; // Ainda não publicado em partes.
    if (!res.ok) throw new Error(`índice ${other}: HTTP ${res.status}`);
    const manifest = await res.json();
    fs.mkdirSync(dir, { recursive: true });
    for (const [id, hash] of manifest.parts) {
      const file = path.join(dir, partFile(id, hash));
      if (fs.existsSync(file)) continue;
      const part = await fetch(
        `${HOST}${partsDir(other)}/${partFile(id, hash)}`,
      );
      if (!part.ok)
        throw new Error(`parte ${other}/${id}: HTTP ${part.status}`);
      fs.writeFileSync(file, await part.text());
    }
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  }
};
const partCount = await writeParts();
console.log(`✓ ${partCount} partes em content/hosting/${partsDir(LANG)}.`);

// 6. Publicação: primeiro imagens, partes e regras (Hosting), depois o banco (apps antigos).
const database = path.join(build, `database-${NODE}.json`);
fs.writeFileSync(
  database,
  JSON.stringify({ version, data: JSON.stringify(content) }),
);
if (!flag("deploy")) {
  console.log("Sem --deploy: nada foi publicado.");
  process.exit(0);
}
// O deploy do Hosting troca o site inteiro: leva junto a versão do app que está no ar (arquivos e
// `latest.json`), senão a atualização ao vivo volta para a cópia antiga de content/hosting/app.
try {
  await keepLiveApp({
    host: HOST.replace(/\/$/, ""),
    appDir: path.join(root, "content", "hosting", "app"),
    writeLatest: true,
  });
} catch (e) {
  fail(`Sem a versão do app em vigor; nada foi publicado (${e.message}).`);
}
try {
  await keepOtherLangs();
} catch (e) {
  fail(`Sem as partes dos outros idiomas; nada foi publicado (${e.message}).`);
}
const firebase = (...cmd) =>
  execFileSync("npx", ["firebase-tools", ...cmd, "--project", PROJECT], {
    cwd: root,
    stdio: "inherit",
  });
try {
  firebase("deploy", "--only", "hosting,database");
  firebase("database:set", `/${NODE}`, database, "--force");
} catch {
  fail("A publicação falhou (login feito com `npx firebase-tools login`?).");
}
console.log(
  `✓ Conteúdo ${version} publicado. Os jogadores recebem na próxima abertura do app.`,
);
