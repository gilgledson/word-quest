/**
 * Conteúdo do jogo em partes, para o aparelho baixar só o que mudou.
 *
 * Cada publicação grava no Firebase Hosting (comprimido pelo próprio Hosting) um arquivo por parte,
 * com a impressão digital do conteúdo no nome (`c/<idioma>/<parte>.<hash>.json`, guardado para
 * sempre pelo cache), e um índice curto (`c/<idioma>/manifest.json`) com a versão e as partes. O
 * aparelho calcula a impressão digital das partes que já tem e baixa só as diferentes.
 *
 * As partes: mundos, rivais, as fases de cada mundo, as variantes de cada mundo e cada tema do
 * Casual. Mudar uma fase baixa uns poucos KB em vez do conteúdo inteiro (~1 MB sem compressão).
 *
 * Também é lido por scripts/publish-content.mjs (o Node roda TypeScript): só sintaxe apagável.
 */
import type { GameContent } from "./validate";

export interface ContentManifest {
  schema: number;
  version: number;
  /** Partes na ordem de montagem: [id, impressão digital]. */
  parts: [string, string][];
}
export type ContentPart = [id: string, data: unknown];

type Catalog = GameContent["catalog"];
type Level = Catalog["levels"][number];
type Variants = Catalog["variants"];
type Theme = Catalog["casual"][number];

/** Mundo de uma variante pela chave (`vila-2` → `vila`). */
const variantWorld = (key: string) => key.replace(/-\d+$/, "");

/** Separa o conteúdo em partes, na ordem em que `joinContent` as junta. */
export function splitContent(content: GameContent): ContentPart[] {
  const { worlds, levels, variants, casual } = content.catalog;
  const parts: ContentPart[] = [
    ["worlds", worlds],
    ["cast", content.cast],
  ];
  const byWorld = new Map<string, Level[]>();
  for (const level of levels) {
    const list = byWorld.get(level.world) ?? [];
    list.push(level);
    byWorld.set(level.world, list);
  }
  for (const [world, list] of byWorld) parts.push([`levels.${world}`, list]);
  const variantGroups = new Map<string, Variants>();
  for (const [key, value] of Object.entries(variants ?? {})) {
    const world = variantWorld(key);
    const group = variantGroups.get(world) ?? {};
    group[key] = value;
    variantGroups.set(world, group);
  }
  for (const [world, group] of variantGroups)
    parts.push([`variants.${world}`, group]);
  for (const theme of casual) parts.push([`casual.${theme.id}`, theme]);
  // Chaves de recursos (ex.: desligar o Construtor sem app novo). Apps antigos ignoram a parte.
  if (content.flags) parts.push(["flags", content.flags]);
  // Catálogo do Grande Livro (~35 KB). Apps antigos ignoram a parte.
  if (content.book) parts.push(["book", content.book]);
  return parts;
}

/** Monta o conteúdo a partir das partes (na ordem do índice). */
export function joinContent(
  schema: number,
  version: number,
  parts: ContentPart[],
): GameContent {
  const catalog = {
    worlds: [],
    levels: [],
    variants: {},
    casual: [],
  } as unknown as Catalog;
  let cast: GameContent["cast"] | undefined;
  let flags: GameContent["flags"] | undefined;
  let book: GameContent["book"] | undefined;
  for (const [id, data] of parts) {
    if (id === "worlds") catalog.worlds = data as Catalog["worlds"];
    else if (id === "cast") cast = data as GameContent["cast"];
    else if (id.startsWith("levels."))
      catalog.levels = [...catalog.levels, ...(data as Level[])];
    else if (id.startsWith("variants."))
      catalog.variants = { ...catalog.variants, ...(data as Variants) };
    else if (id.startsWith("casual."))
      catalog.casual = [...catalog.casual, data as Theme];
    else if (id === "flags") flags = data as GameContent["flags"];
    else if (id === "book") book = data as GameContent["book"];
  }
  return {
    schema,
    version,
    catalog,
    cast: cast as GameContent["cast"],
    ...(flags && { flags }),
    ...(book && { book }),
  };
}

/** Impressão digital de uma parte: SHA-256 do texto JSON, 16 primeiros dígitos (hex). */
export async function partHash(data: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Pasta das partes de um idioma no Hosting. */
export const partsDir = (lang: string) => `c/${lang}`;
/** Nome do arquivo de uma parte (fica para sempre no cache: o nome muda quando ela muda). */
export const partFile = (id: string, hash: string) => `${id}.${hash}.json`;
