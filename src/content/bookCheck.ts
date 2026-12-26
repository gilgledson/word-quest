/**
 * Conferência do catálogo do Grande Livro que chega com o conteúdo. Sem dependências: também é
 * lida por scripts/publish-content.mjs (o Node roda TypeScript): só sintaxe apagável.
 */
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => typeof v === "string" && v.trim() !== "";

/** Formato do catálogo do livro (o mesmo `BookCatalog` de game/book.ts, sem importá-lo). */
export interface BookCatalogData {
  v: 1;
  lang: "pt" | "en" | "es";
  collections: string[];
  worlds: string[];
  words: Record<string, [number, number, string, number?]>;
}
/** Erros do catálogo do livro; lista vazia = válido. */
export function bookCatalogErrors(raw: unknown): string[] {
  if (!isRecord(raw)) return ["livro malformado"];
  const c = raw as unknown as BookCatalogData;
  if (c.v !== 1) return ["livro: formato desconhecido"];
  if (!["pt", "en", "es"].includes(c.lang)) return ["livro: idioma inválido"];
  if (!Array.isArray(c.collections) || !c.collections.every(text))
    return ["livro: coleções inválidas"];
  if (!Array.isArray(c.worlds) || !isRecord(c.words))
    return ["livro malformado"];
  const errors: string[] = [];
  /** Número da figurinha (opcional): inteiro positivo, sem repetir dentro da coleção. */
  const numbers = new Set<string>();
  for (const [w, e] of Object.entries(c.words)) {
    if (Array.isArray(e) && e[3] !== undefined) {
      const id = `${e[0]}:${e[3]}`;
      if (!Number.isInteger(e[3]) || (e[3] as number) < 1 || numbers.has(id))
        errors.push(`livro: número de ${w} inválido`);
      numbers.add(id);
    }
    if (
      !/^[A-ZÑ]+$/.test(w) ||
      !Array.isArray(e) ||
      !Number.isInteger(e[0]) ||
      !c.collections[e[0]] ||
      !Number.isInteger(e[1]) ||
      e[1] < 0 ||
      e[1] > 4 ||
      !text(e[2])
    )
      errors.push(`livro: ${w} inválida`);
    if (errors.length > 5) break;
  }
  return errors;
}
