// Dicionários do Construtor de Palavras (src/services/builderDictionary.ts) no Firebase Hosting.
//
// Como as partes do conteúdo (live-parts.mjs): o Hosting troca o site inteiro a cada deploy e os
// dicionários (content/hosting/dict/<idioma>, gerados por scripts/build-builder-dict.mjs) não ficam
// no git. Quem publica o site precisa levar junto os que estão no ar, senão o Construtor para de
// abrir para quem ainda não baixou o dicionário.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Para cada idioma de `langs`: se esta máquina já tem `dict/<idioma>/manifest.json` (dicionário novo
 * gerado aqui), ele vale; senão baixa o índice e o arquivo em vigor, conferindo tamanho e sha256.
 * Idioma ainda sem dicionário no ar (404) é pulado. Devolve `{ idioma: versão }` dos que vão no
 * deploy. Erros viram exceções: nada deve ser publicado.
 */
export async function keepLiveDicts({ host, hostingDir, langs }) {
  const kept = {};
  for (const lang of langs) {
    const dir = path.join(hostingDir, "dict", lang);
    const local = path.join(dir, "manifest.json");
    if (fs.existsSync(local)) {
      const manifest = JSON.parse(fs.readFileSync(local, "utf8"));
      if (!fs.existsSync(path.join(hostingDir, manifest.url)))
        throw new Error(`falta ${manifest.url} nesta máquina`);
      kept[lang] = manifest.version;
      continue;
    }
    const base = host.replace(/\/$/, "");
    const res = await fetch(`${base}/dict/${lang}/manifest.json`, {
      cache: "no-store",
    });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`índice ${lang}: HTTP ${res.status}`);
    const text = await res.text();
    const manifest = JSON.parse(text);
    if (!/^\/dict\/[a-z]{2}\/[\w-]+\.dawg$/.test(manifest.url ?? ""))
      throw new Error(`endereço estranho no índice ${lang}`);
    const file = await fetch(`${base}${manifest.url}`);
    if (!file.ok) throw new Error(`dicionário ${lang}: HTTP ${file.status}`);
    const bytes = Buffer.from(await file.arrayBuffer());
    const sha = crypto.createHash("sha256").update(bytes).digest("hex");
    if (bytes.length !== manifest.bytes || sha !== manifest.sha256)
      throw new Error(`dicionário ${lang} diferente do índice`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(hostingDir, manifest.url), bytes);
    fs.writeFileSync(local, text);
    kept[lang] = manifest.version;
  }
  return kept;
}
