// Eval da grade do "Crie seu tema": monta grades com as listas salvas pelo avaliar-tema
// (functions/scripts/avaliar-tema.mjs --saida=x.json) e mede o que o jogador vê: casas mortas,
// palavras por grade e quais tamanhos de palavra o montador usa de verdade.
// Uso: npx tsx scripts/avaliar-grade.ts x.json [y.json ...] [--grades=8]
import { readFileSync } from "node:fs";
import {
  bancoDe,
  montarGrade,
  TEMA_IA_SIZES,
  type TemaEntrada,
} from "../src/game/temaIA";

const arquivos = process.argv.slice(2).filter((a) => !a.startsWith("--"));
// --banco: completa os buracos com as palavras curtas do catálogo do idioma (scripts/data).
const BANCO = process.argv.includes("--banco");
// --banco-jev=arquivo.json --nota=0.7: só as palavras do banco que o Jev deu como do tema.
const argv = (k: string) =>
  process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const JEV_BANCO = argv("banco-jev");
const NOTA = Number(argv("nota") ?? 0.7);
const notasBanco = JEV_BANCO
  ? (JSON.parse(readFileSync(JEV_BANCO, "utf8")) as Record<
      string,
      { palavra: string; nota: number | null }[]
    >)
  : null;
const bancoDoTema = (lang: string, tema: string) => {
  const b = catalogo(lang);
  if (!notasBanco) return b;
  const ok = new Set(
    (notasBanco[tema] ?? [])
      .filter((x) => (x.nota ?? 0) >= NOTA)
      .map((x) => x.palavra),
  );
  // --duas: as de 2 letras entram mesmo fora do tema (a "cola" dos cruzamentos).
  const duas = process.argv.includes("--duas");
  return b.filter((e) => ok.has(e.palavra) || (duas && e.palavra.length === 2));
};
// O mesmo banco que vai no app (scripts/gerar-banco-tema.mjs).
const catalogo = (lang: string): TemaEntrada[] =>
  bancoDe(
    JSON.parse(readFileSync(`src/game/bancoTema/${lang}.json`, "utf8")) as [
      string,
      string,
    ][],
  );
const GRADES = Number(
  process.argv.find((a) => a.startsWith("--grades="))?.split("=")[1] ?? 8,
);

type Linha = {
  tema: string;
  lang: string;
  lista: TemaEntrada[];
  banco?: string[] | null;
};

const media = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
const r1 = (x: number) => Math.round(x * 10) / 10;

for (const arquivo of arquivos) {
  const { linhas } = JSON.parse(readFileSync(arquivo, "utf8")) as {
    linhas: Linha[];
  };
  console.log(`\n== ${arquivo}`);
  // Por tamanho de palavra: quantas havia na lista e quantas o montador usou (somando as grades).
  const naLista: Record<number, number> = {};
  const usadas: Record<number, number> = {};
  const geral: { mortas: number[]; palavras: number[]; falhas: number } = {
    mortas: [],
    palavras: [],
    falhas: 0,
  };
  for (const l of linhas) {
    for (const e of l.lista)
      naLista[e.palavra.length] = (naLista[e.palavra.length] ?? 0) + 1;
    const porTamanho: string[] = [];
    for (const size of TEMA_IA_SIZES) {
      const mortas: number[] = [];
      const palavras: number[] = [];
      const doTema: number[] = [];
      const evitar: string[][] = [];
      let falhas = 0;
      for (let g = 0; g < GRADES; g++) {
        const p = montarGrade(l.lista, {
          id: "eval",
          rows: size.rows,
          cols: size.cols,
          minWords: size.minWords,
          seed: 1000 + g * 7919,
          evitar: evitar.slice(-4),
          ...((BANCO || notasBanco || l.banco) && {
            // A lista do eval traz o banco aprovado pelo Jev: 2 letras + aprovadas, como no app.
            banco: l.banco
              ? catalogo(l.lang).filter(
                  (e) => e.palavra.length === 2 || l.banco.includes(e.palavra),
                )
              : bancoDoTema(l.lang, l.tema),
          }),
        });
        if (!p) {
          falhas++;
          continue;
        }
        const letras = new Set<string>();
        const pistas = new Set<string>();
        for (const w of p.words) {
          pistas.add(`${w.clueRow},${w.clueCol}`);
          for (let i = 0; i < w.answer.length; i++) {
            const r =
              w.direction === "horizontal" ? w.startRow : w.startRow + i;
            const c =
              w.direction === "horizontal" ? w.startCol + i : w.startCol;
            letras.add(`${r},${c}`);
          }
          usadas[w.answer.length] = (usadas[w.answer.length] ?? 0) + 1;
        }
        mortas.push(size.rows * size.cols - letras.size - pistas.size);
        palavras.push(p.words.length);
        // Do tema: as que vieram da lista da IA (o resto é do banco).
        const tema = new Set(l.lista.map((e) => e.palavra));
        doTema.push(p.words.filter((w) => tema.has(w.answer)).length);
        evitar.push(p.words.map((w) => w.answer));
      }
      geral.mortas.push(...mortas);
      geral.palavras.push(...palavras);
      geral.falhas += falhas;
      porTamanho.push(
        `${size.id}: ${r1(media(mortas))} mortas, ${r1(media(palavras))} palavras (${r1(media(doTema))} do tema)${falhas ? `, ${falhas} falhas` : ""}`,
      );
    }
    console.log(
      `${l.lang} ${l.tema} (${l.lista.length}): ${porTamanho.join(" | ")}`,
    );
  }
  console.log(
    `Média: ${r1(media(geral.mortas))} casas mortas, ${r1(media(geral.palavras))} palavras por grade, ${geral.falhas} grades que não fecharam`,
  );
  const tamanhos = Object.keys(naLista)
    .map(Number)
    .sort((a, b) => a - b);
  const totalUsadas = tamanhos.reduce((s, t) => s + (usadas[t] ?? 0), 0);
  const totalLista = tamanhos.reduce((s, t) => s + naLista[t], 0);
  console.log(
    "Tamanho | na lista | usadas nas grades | uso por palavra da lista",
  );
  for (const t of tamanhos)
    console.log(
      `${t} letras | ${Math.round((100 * naLista[t]) / totalLista)}% | ${Math.round((100 * (usadas[t] ?? 0)) / totalUsadas)}% | ${r1((usadas[t] ?? 0) / naLista[t])}`,
    );
}
