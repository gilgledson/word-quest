#!/usr/bin/env node
/**
 * Painéis do PostHog (docs/posthog/paineis.json), SÓ LEITURA.
 *
 *   node scripts/posthog-paineis.mjs            confere o arquivo e lista as consultas (sem rede)
 *   node scripts/posthog-paineis.mjs --rodar    roda cada consulta no endpoint /query/ e mostra o resumo
 *
 * Para --rodar: POSTHOG_PERSONAL_API_KEY (escopo `query:read`, chave limitada ao projeto) e
 * POSTHOG_PROJECT_ID no ambiente; POSTHOG_APP_HOST opcional (padrão https://eu.posthog.com).
 * Nada é criado nem alterado no PostHog; a chave nunca vai para o repositório nem para o jogo.
 */
import { readFileSync } from "node:fs";

const KINDS = new Set(["FunnelsQuery", "RetentionQuery", "HogQLQuery"]);
const file = new URL("../docs/posthog/paineis.json", import.meta.url);
const { paineis } = JSON.parse(readFileSync(file, "utf8"));

let problems = 0;
for (const painel of paineis)
  for (const c of painel.consultas)
    if (!KINDS.has(c.query?.kind)) {
      problems++;
      console.error(`tipo inválido em "${painel.nome}" / "${c.nome}"`);
    }
if (problems) process.exit(1);

if (!process.argv.includes("--rodar")) {
  for (const painel of paineis) {
    console.log(painel.nome);
    for (const c of painel.consultas)
      console.log(`  - ${c.nome} (${c.query.kind})`);
  }
  process.exit(0);
}

const key = process.env.POSTHOG_PERSONAL_API_KEY;
const project = process.env.POSTHOG_PROJECT_ID;
const host = process.env.POSTHOG_APP_HOST ?? "https://eu.posthog.com";
if (!key || !project) {
  console.error(
    "Faltam POSTHOG_PERSONAL_API_KEY e POSTHOG_PROJECT_ID no ambiente.",
  );
  process.exit(1);
}
if (!/^https:\/\/(eu|us)\.posthog\.com$/.test(host)) {
  console.error(
    "POSTHOG_APP_HOST deve ser https://eu.posthog.com ou https://us.posthog.com",
  );
  process.exit(1);
}

for (const painel of paineis) {
  console.log(`\n# ${painel.nome}`);
  for (const c of painel.consultas) {
    const res = await fetch(`${host}/api/projects/${project}/query/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: c.query, name: `wordquest: ${c.nome}` }),
    });
    if (!res.ok) {
      problems++;
      console.log(
        `  ✗ ${c.nome}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`,
      );
      continue;
    }
    const data = await res.json();
    const rows = data.results ?? [];
    console.log(
      `  ✓ ${c.nome}: ${Array.isArray(rows) ? rows.length : 0} linhas`,
    );
    console.log(`    ${JSON.stringify(rows).slice(0, 300)}`);
  }
}
process.exit(problems ? 1 : 0);
