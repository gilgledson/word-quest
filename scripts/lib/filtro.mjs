// Filtro de palavras impróprias, o mesmo para todos os geradores (Aventura, Casual e, depois, a Torre)
// e para o teste do conteúdo publicado (src/tests/filtro-palavras.test.ts).
//
// Cada idioma tem dois arquivos em scripts/data[/<idioma>]/:
// - bloqueadas.txt: respostas que nunca entram numa grade (violência, armas, morte, sexo, álcool,
//   drogas, ofensas). Uma por linha; "#" começa um comentário.
// - pistas-proibidas.txt: termos que não podem aparecer no texto da pista nem da dica. Um por
//   linha; termo terminado em "*" pega o começo da palavra (VIOLENT* pega VIOLENTO e VIOLENTA).
//
// O evitar.txt continua separado, só para palavras raras ou difíceis demais. O regionais.txt (por enquanto
// só em es) junta as palavras de uma região só ou com duplo sentido leve em algum país: também ficam fora
// do sorteio, e as que já estão em fases publicadas precisam de uma dica que nomeie a outra forma.
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(
  new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
);
const dataDir = (lang) =>
  path.join(here, "..", "data", ...(lang === "pt" ? [] : [lang]));

/** Maiúsculas sem acento (o Ñ fica, como em lib/lang.mjs). */
export const plain = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/(?<![nN])̃|[̀-̂̄-ͯ]/g, "")
    .normalize("NFC")
    .toUpperCase();

const readList = (file) =>
  fs.existsSync(file)
    ? fs
        .readFileSync(file, "utf8")
        .split("\n")
        .map((l) => plain(l.replace(/#.*/, "").trim()))
        .filter(Boolean)
    : [];

/** Palavras regionais (regionais.txt): as de um país só ou com duplo sentido leve em algum país. */
export const loadRegional = (lang) =>
  readList(path.join(dataDir(lang), "regionais.txt"));

/**
 * Palavras fora do sorteio (evitar.txt e regionais.txt): não são um erro se já estiverem numa grade.
 */
export const loadAvoid = (lang) => [
  ...readList(path.join(dataDir(lang), "evitar.txt")),
  ...loadRegional(lang),
];

/**
 * O filtro de um idioma: `blocked(palavra)`, `badTerms(texto)` (os termos proibidos achados) e
 * `problems(entrada)` para uma palavra de grade ({answer, clue, dica}) ou do catálogo
 * ({palavra, pista, dica}).
 */
export function loadFilter(lang) {
  const words = new Set(readList(path.join(dataDir(lang), "bloqueadas.txt")));
  const exact = new Set();
  const prefixes = [];
  for (const t of readList(path.join(dataDir(lang), "pistas-proibidas.txt")))
    if (t.endsWith("*")) prefixes.push(t.slice(0, -1));
    else exact.add(t);
  const blocked = (w) => words.has(plain(w));
  const badTerms = (text) =>
    plain(text ?? "")
      .split(/[^A-ZÑ]+/)
      .filter(
        (tok) =>
          tok && (exact.has(tok) || prefixes.some((p) => tok.startsWith(p))),
      );
  const problems = (e) => {
    const answer = e.answer ?? e.palavra;
    const out = [];
    if (blocked(answer)) out.push(`${answer}: palavra bloqueada`);
    for (const [field, text] of [
      ["pista", e.clue ?? e.pista],
      ["dica", e.dica],
    ])
      for (const t of badTerms(text))
        out.push(`${answer}: ${field} "${text}" tem "${t}"`);
    return out;
  };
  return { lang, words, blocked, badTerms, problems };
}

/**
 * As entradas do catálogo validado (`validateClues().valid`: {word, clue, dica}) que um gerador pode
 * sortear: sem palavra bloqueada, sem termo proibido na pista ou na dica e fora do evitar.txt.
 * Mostra no console o que ficou de fora por ser imprópria, para a revisão ver.
 */
export function usableEntries(valid, lang, { quiet = false } = {}) {
  const f = loadFilter(lang);
  const avoid = new Set(loadAvoid(lang));
  const out = [];
  const cut = [];
  for (const e of valid) {
    if (f.problems({ answer: e.word, clue: e.clue, dica: e.dica }).length)
      cut.push(e.word);
    else if (!avoid.has(plain(e.word))) out.push(e);
  }
  if (cut.length && !quiet)
    console.log(
      `Filtro (${lang}): ${cut.length} palavras impróprias fora do sorteio: ${cut.join(" ")}`,
    );
  return out;
}
