/**
 * Banco do "Crie seu tema": as palavras curtas (2 a 4 letras) do catálogo de cada idioma, com a
 * pista revisada, para o montador do app fechar os vãos que a lista da IA deixa
 * (src/game/temaIA.ts, opção `banco`). Passa pelo mesmo filtro das fases (bloqueadas, pistas
 * proibidas e evitar.txt).
 *
 * Uso: node scripts/gerar-banco-tema.mjs  → src/game/bancoTema/{pt,es,en,fr}.json (app) e
 * functions/bancoTema/ (o servidor, onde o Jev escolhe as do tema).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadAvoid, loadFilter, plain } from "./lib/filtro.mjs";

for (const lang of ["pt", "es", "en", "fr"]) {
  const dir = lang === "pt" ? "scripts/data" : `scripts/data/${lang}`;
  const catalogo = JSON.parse(readFileSync(`${dir}/catalogo.json`, "utf8"));
  const f = loadFilter(lang);
  const avoid = new Set(loadAvoid(lang));
  const visto = new Set();
  const out = [];
  for (const e of catalogo) {
    if (!/^[A-ZÑ]{2,4}$/.test(e.palavra) || visto.has(e.palavra)) continue;
    if (avoid.has(plain(e.palavra)) || f.problems(e).length) continue;
    visto.add(e.palavra);
    out.push([e.palavra, e.pista]);
  }
  const json = "[\n" + out.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n";
  for (const dir of ["src/game/bancoTema", "functions/bancoTema"]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/${lang}.json`, json);
  }
  console.log(lang, out.length);
}
