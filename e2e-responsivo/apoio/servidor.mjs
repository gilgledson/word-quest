// Servidor dos testes de responsividade: só arquivos prontos (nada do servidor de desenvolvimento).
//
//   PORTA      http://localhost:4180   página do portal de mentira (e2e-responsivo/portal)
//   PORTA + 1  http://127.0.0.1:4181   /playgama, /gamepix e /crazygames: os pacotes dos portais
//   PORTA + 2  http://127.0.0.1:4182   o pacote do site (dist/), na raiz
//
// Para testar outros pacotes (ex.: o zip que está no ar), aponte a pasta: DIR_PLAYGAMA=/caminho.
import { createServer } from "node:http";
import { existsSync, readdirSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("../../", import.meta.url));
const porta = Number(process.env.PORTA_RESPONSIVO ?? 4180);
const pasta = (nome, padrao) => path.resolve(raiz, process.env[nome] ?? padrao);
const pacotes = {
  playgama: pasta("DIR_PLAYGAMA", "dist-playgama"),
  gamepix: pasta("DIR_GAMEPIX", "dist-gamepix"),
  crazygames: pasta("DIR_CRAZYGAMES", "dist-crazygames"),
};
const site = pasta("DIR_WEB", "dist");

for (const [nome, dir] of Object.entries({ ...pacotes, site }))
  if (!existsSync(path.join(dir, "index.html"))) {
    console.error(
      `Falta o pacote "${nome}" em ${dir}. Rode: npm run build:responsivo`,
    );
    process.exit(1);
  }

// Pacote velho aprova código que ninguém testou: avisa quando src/ mudou depois do build.
const mudou = Math.max(
  ...readdirSync(path.join(raiz, "src"), { recursive: true }).map(
    (f) => statSync(path.join(raiz, "src", f)).mtimeMs,
  ),
);
for (const [nome, dir] of Object.entries({ ...pacotes, site }))
  if (!process.env.CI && statSync(path.join(dir, "index.html")).mtimeMs < mudou)
    console.error(
      `AVISO: o pacote "${nome}" é mais velho que src/. Rode: npm run build:responsivo`,
    );

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".webmanifest": "application/manifest+json",
};

/** Serve `dir`; com `spa`, endereço sem arquivo cai no index.html (rotas do site). */
async function arquivo(res, dir, pedido, spa) {
  const alvo = path.join(dir, path.normalize(pedido));
  const dentro = alvo === dir || alvo.startsWith(dir + path.sep);
  let nome = dentro ? alvo : "";
  if (nome && existsSync(nome) && statSync(nome).isDirectory())
    nome = path.join(nome, "index.html");
  if (!nome || !existsSync(nome)) {
    if (!spa || path.extname(pedido)) {
      res.writeHead(404).end();
      return;
    }
    nome = path.join(dir, "index.html");
  }
  res.writeHead(200, {
    "Content-Type": TIPOS[path.extname(nome)] ?? "application/octet-stream",
    "Cache-Control": "no-store",
  });
  res.end(await readFile(nome));
}

function ouvir(deslocamento, atender) {
  createServer((req, res) => {
    const pedido = decodeURIComponent(
      new URL(req.url ?? "/", "http://local").pathname,
    );
    atender(res, pedido).catch((erro) => {
      console.error(erro);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  }).listen(porta + deslocamento);
}

ouvir(2, (res, pedido) => arquivo(res, site, pedido, true));
ouvir(1, async (res, pedido) => {
  const [, nome, ...resto] = pedido.split("/");
  if (!Object.hasOwn(pacotes, nome)) {
    res.writeHead(404).end();
    return;
  }
  await arquivo(res, pacotes[nome], resto.join("/"), false);
});
// Por último: é esta porta que o Playwright espera responder.
ouvir(0, (res, pedido) =>
  arquivo(res, path.join(raiz, "e2e-responsivo/portal"), pedido, false),
);
