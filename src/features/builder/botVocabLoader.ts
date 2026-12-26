/** Carrega o vocabulário do bot do idioma (arquivo pequeno do próprio app) e o cruza com o dicionário. */
import { botWordList } from "../../game/builder/botVocab";
import type { DawgValidator } from "../../game/builder/dictionary";
import type { BuilderLang } from "../../game/builder/types";

const cache = new Map<string, string[]>();
const bases: Record<BuilderLang, () => Promise<{ default: string[] }>> = {
  pt: () => import("../../data/builder/bot-words-pt.json"),
  es: () => import("../../data/builder/bot-words-es.json"),
  en: () => import("../../data/builder/bot-words-en.json"),
  fr: () => import("../../data/builder/bot-words-fr.json"),
};

export async function botWords(
  lang: BuilderLang,
  dict: DawgValidator,
): Promise<string[]> {
  const key = `${lang}:${dict.version}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const base = (await bases[lang]()).default;
  const list = botWordList(lang, base, dict);
  cache.set(key, list);
  return list;
}
