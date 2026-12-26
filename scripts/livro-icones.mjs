// Confere os ícones das figurinhas do Grande Livro (src/data/livro/icones.json):
// cada palavra existe no catálogo do idioma, cada código tem o SVG em public/art/livro/emoji/
// e não sobra SVG sem uso. Os desenhos são da OpenMoji (https://openmoji.org, CC BY-SA 4.0,
// versão colorida 618×618 do repositório hfg-gmuend/openmoji).
//
//   node scripts/livro-icones.mjs            só confere
//   node scripts/livro-icones.mjs --limpar   apaga os SVGs que nenhuma palavra usa
import { existsSync, readdirSync, readFileSync, unlinkSync } from "node:fs";

const raiz = new URL("..", import.meta.url);
const pasta = new URL("public/art/livro/emoji/", raiz);
const icones = JSON.parse(
  readFileSync(new URL("src/data/livro/icones.json", raiz), "utf8"),
);
const erros = [];
const usados = new Set();
for (const [lang, mapa] of Object.entries(icones)) {
  const { words } = JSON.parse(
    readFileSync(new URL(`src/data/livro/${lang}.json`, raiz), "utf8"),
  );
  for (const [palavra, hex] of Object.entries(mapa)) {
    if (!words[palavra]) erros.push(`${lang}: ${palavra} não está no catálogo`);
    if (!/^[0-9A-F]{4,6}(-[0-9A-F]{4,6})*$/.test(hex))
      erros.push(`${lang}: código inválido em ${palavra} (${hex})`);
    usados.add(hex);
    if (!existsSync(new URL(`${hex}.svg`, pasta)))
      erros.push(`${lang}: falta ${hex}.svg (${palavra})`);
  }
  console.log(`${lang}: ${Object.keys(mapa).length} figurinhas com ícone`);
}
const sobras = readdirSync(pasta).filter(
  (f) => f.endsWith(".svg") && !usados.has(f.slice(0, -4)),
);
if (sobras.length && process.argv.includes("--limpar")) {
  for (const f of sobras) unlinkSync(new URL(f, pasta));
  console.log(`${sobras.length} SVGs sem uso apagados`);
} else if (sobras.length) erros.push(`SVGs sem uso: ${sobras.join(", ")}`);
console.log(`${usados.size} desenhos diferentes`);
if (erros.length) {
  console.error(erros.join("\n"));
  process.exit(1);
}
