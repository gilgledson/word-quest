// Eval do "Crie seu tema": roda a criação de verdade (mesma gerarTema da Function) com a OpenAI,
// sem banco, em temas fixos, e mede quanto da lista a revisão aproveita.
// Uso: node functions/scripts/avaliar-tema.mjs [--so=pt] [--saida=arquivo.json] [--revisor=jev]
// Chaves: OPENAI_API_KEY (e JEV_API_KEY com --revisor=jev) no ambiente ou em functions/.env.local.
// Custa chamadas à IA (3 por tema): rode só quando for comparar uma mudança no pedido ou na revisão.
import { writeFileSync } from "node:fs";
import { gerarTema, JEV_MODEL, JEV_URL, TEMA_MODEL } from "../temaIA.js";

try {
  process.loadEnvFile(new URL("../.env.local", import.meta.url));
} catch {
  /* As variáveis do ambiente também valem. */
}

/**
 * Cada caso: tema, idioma, palavras do tema que NÃO podem sair se a IA as trouxer (a revisão
 * tirou por engano em temas reais) e palavras que não devem ficar (fora do tema).
 */
const CASOS = [
  {
    tema: "Família",
    lang: "pt",
    ficam: ["NOIVO", "BISAVO", "COLO", "MAE", "PAI", "AVO", "TIO"],
    saem: ["RUA", "LANCHE", "VELA"],
  },
  {
    tema: "Espaço",
    lang: "pt",
    ficam: ["SOLAR", "POLAR", "LUA", "SOL", "ASTRO"],
    saem: [],
  },
  {
    tema: "Fazenda",
    lang: "pt",
    ficam: ["CAJU", "VACA", "BOI", "MILHO"],
    saem: [],
  },
  { tema: "Cozinha", lang: "pt", ficam: ["PANELA", "FOGAO", "SAL"], saem: [] },
  {
    tema: "Playa",
    lang: "es",
    ficam: ["OLA", "ALGA", "MAREA", "ARENA", "MAR", "SOL"],
    saem: [],
  },
  {
    tema: "Comida",
    lang: "es",
    ficam: ["PERA", "SALSA", "PAN", "ARROZ"],
    saem: [],
  },
  {
    tema: "Ocean",
    lang: "en",
    ficam: ["WAVE", "TIDE", "SEA", "FISH"],
    saem: [],
  },
];

const arg = (k) =>
  process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const so = arg("so");
const revisor = arg("revisor") ?? "gpt";
const temaMin = arg("tema-min") ? Number(arg("tema-min")) : undefined;
const pistaMin = arg("pista-min") ? Number(arg("pista-min")) : undefined;
const saida = arg("saida");
const key = process.env.OPENAI_API_KEY;
if (!key) {
  console.error("Falta OPENAI_API_KEY no ambiente.");
  process.exit(2);
}

async function ask(pedido, ms = 110_000) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(pedido),
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}`);
  const body = await res.json();
  if (body.status === "incomplete") throw new Error("incompleta");
  const text = (body.output ?? [])
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text)
    .join("");
  return {
    text,
    input: body.usage?.input_tokens ?? 0,
    output: body.usage?.output_tokens ?? 0,
  };
}

const jevKey = process.env.JEV_API_KEY;
if ((revisor === "jev" || process.argv.includes("--banco-jev")) && !jevKey) {
  console.error("Falta JEV_API_KEY no ambiente ou em functions/.env.local.");
  process.exit(2);
}
let jevFalhas = 0;
const jevUso = { chamadas: 0, input: 0, output: 0 };
async function askJev(pedido) {
  jevUso.chamadas++;
  const res = await fetch(JEV_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jevKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(pedido),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    jevFalhas++;
    console.error(`Jev ${res.status}: ${(await res.text()).slice(0, 200)}`);
    throw new Error(`Jev ${res.status}`);
  }
  const body = await res.json();
  jevUso.input += body.usage?.input_tokens ?? 0;
  jevUso.output += body.usage?.output_tokens ?? 0;
  return body;
}
const jev =
  revisor === "jev"
    ? {
        ask: askJev,
        temaMin,
        pistaMin,
        warn: (m, d) => console.error(m, JSON.stringify(d)),
      }
    : null;

const nome = (r) => (typeof r === "string" ? r : r.palavra);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 100);

console.log(
  `Modelo: ${TEMA_MODEL}; revisor: ${revisor === "jev" ? JEV_MODEL : "gpt"}`,
);
const linhas = [];
let falhas = 0;
for (const caso of CASOS.filter((c) => !so || c.lang === so)) {
  const t0 = Date.now();
  let r;
  try {
    r = await gerarTema(
      caso.tema,
      caso.lang,
      ask,
      undefined,
      jev,
      process.argv.includes("--banco-jev") ? askJev : null,
    );
  } catch (e) {
    falhas++;
    console.log(
      JSON.stringify({
        tema: caso.tema,
        lang: caso.lang,
        erro: String(e.message),
      }),
    );
    continue;
  }
  const finais = new Set(r.palavras.map((p) => p.palavra));
  const removidas = r.removidas.map(nome);
  const trazidas = new Set([...finais, ...removidas]);
  // Palavras boas que a IA trouxe mas a revisão tirou: o erro que queremos zerar.
  const perdidas = caso.ficam.filter((w) => trazidas.has(w) && !finais.has(w));
  const ficaramRuins = caso.saem.filter((w) => finais.has(w));
  const linha = {
    tema: caso.tema,
    lang: caso.lang,
    geradas: r.geradas,
    finais: r.palavras.length,
    aproveitamento: pct(r.palavras.length, r.geradas),
    removidas: r.removidas.map((x) =>
      typeof x === "string" ? x : `${x.palavra}:${x.motivo}`,
    ),
    corrigidas: (r.corrigidas ?? []).map(
      (c) => `${c.palavra}: ${c.antes} → ${c.pista}`,
    ),
    novas: r.novas ?? [],
    recusadas: r.recusadas ?? [],
    // As menores notas do Jev, para calibrar os limites.
    piorTema: (r.notas ?? [])
      .filter((n) => n.tema !== null)
      .sort((a, b) => a.tema - b.tema)
      .slice(0, 8)
      .map((n) => `${n.palavra}${n.refeita ? "*" : ""}:${n.tema.toFixed(2)}`),
    piorPista: (r.notas ?? [])
      .filter((n) => n.pista !== null)
      .sort((a, b) => a.pista - b.pista)
      .slice(0, 8)
      .map((n) => `${n.palavra}${n.refeita ? "*" : ""}:${n.pista.toFixed(2)}`),
    semNota: (r.notas ?? []).filter((n) => n.tema === null).length,
    boasPerdidas: perdidas,
    ruinsQueFicaram: ficaramRuins,
    segundos: Math.round((Date.now() - t0) / 1000),
    tokens: r.tokens.input + r.tokens.output,
    grades: r.grades,
    banco: r.banco,
    completadas: r.completadas,
    gptEntrada: r.tokens.input,
    gptSaida: r.tokens.output,
  };
  // A lista inteira vai no arquivo de saída (o avaliar-grade monta as grades com ela).
  linhas.push({ ...linha, lista: r.palavras });
  console.log(JSON.stringify(linha));
}
const soma = (k) => linhas.reduce((s, l) => s + l[k], 0);
const boas = linhas.reduce((s, l) => s + l.boasPerdidas.length, 0);
const resumo = {
  temas: linhas.length,
  falhas,
  aproveitamentoMedio: pct(soma("finais"), soma("geradas")),
  removidasPorTema: +(
    linhas.reduce((s, l) => s + l.removidas.length, 0) / (linhas.length || 1)
  ).toFixed(1),
  corrigidasPorTema: +(
    linhas.reduce((s, l) => s + l.corrigidas.length, 0) / (linhas.length || 1)
  ).toFixed(1),
  boasPerdidas: boas,
  ruinsQueFicaram: linhas.reduce((s, l) => s + l.ruinsQueFicaram.length, 0),
  segundosMedio: Math.round(soma("segundos") / (linhas.length || 1)),
  fecham3: linhas.filter((l) => Object.values(l.grades).every((n) => n >= 3))
    .length,
  completados: linhas.filter((l) => l.completadas > 0).length,
  jevFalhas,
  gptEntradaPorTema: Math.round(soma("gptEntrada") / (linhas.length || 1)),
  gptSaidaPorTema: Math.round(soma("gptSaida") / (linhas.length || 1)),
  jevChamadasPorTema: +(jevUso.chamadas / (linhas.length || 1)).toFixed(1),
  jevEntradaPorTema: Math.round(jevUso.input / (linhas.length || 1)),
  jevSaidaPorTema: Math.round(jevUso.output / (linhas.length || 1)),
};
console.log("\nResumo: " + JSON.stringify(resumo));
if (saida)
  writeFileSync(
    saida,
    JSON.stringify({ modelo: TEMA_MODEL, resumo, linhas }, null, 2),
  );
process.exitCode = falhas ? 1 : 0;
