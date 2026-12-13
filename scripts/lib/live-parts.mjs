// Partes do conteúdo (src/content/parts.ts) no Firebase Hosting.
//
// O Hosting troca o site inteiro a cada deploy, e as partes (content/hosting/c/<idioma>) não ficam
// no git. Quem publica o site (o app em publish-app.mjs ou o conteúdo em publish-content.mjs)
// precisa levar junto as partes que estão no ar: senão elas somem, o app volta a baixar o conteúdo
// inteiro do banco (~1 MB por jogador) e a conta do banco sobe.
import fs from "node:fs";
import path from "node:path";
// O Node roda TypeScript direto: os mesmos nomes e impressões digitais que o app confere.
import { partFile, partHash, partsDir } from "../../src/content/parts.ts";

/**
 * Baixa para `hostingDir` as partes em vigor de cada idioma de `langs` (cada parte conferida pela
 * impressão digital) e o índice delas. Idioma ainda sem partes no ar (404) é pulado. Devolve
 * `{ idioma: versão }` dos idiomas mantidos. Erros viram exceções: nada deve ser publicado.
 */
export async function keepLiveParts({ host, hostingDir, langs }) {
  const kept = {};
  for (const lang of langs) {
    const base = `${host.replace(/\/$/, "")}/${partsDir(lang)}`;
    const res = await fetch(`${base}/manifest.json`, { cache: "no-store" });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`índice ${lang}: HTTP ${res.status}`);
    const text = await res.text();
    const manifest = JSON.parse(text);
    const dir = path.join(hostingDir, partsDir(lang));
    fs.mkdirSync(dir, { recursive: true });
    for (const [id, hash] of manifest.parts) {
      const file = path.join(dir, partFile(id, hash));
      if (fs.existsSync(file)) continue;
      const part = await fetch(`${base}/${partFile(id, hash)}`);
      if (!part.ok) throw new Error(`parte ${lang}/${id}: HTTP ${part.status}`);
      const body = await part.text();
      if ((await partHash(JSON.parse(body))) !== hash)
        throw new Error(`impressão digital diferente em ${lang}/${id}.`);
      fs.writeFileSync(file, body);
    }
    fs.writeFileSync(path.join(dir, "manifest.json"), text);
    kept[lang] = manifest.version;
  }
  return kept;
}
