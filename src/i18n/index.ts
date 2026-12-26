/**
 * Idioma do jogo (pt-BR, inglês ou espanhol da América Latina). O idioma vale para a sessão inteira: muda nas Configurações e o
 * app recarrega, porque o conteúdo (fases, temas, rivais) de cada idioma é montado antes da primeira
 * tela. Na primeira abertura vem do aparelho: português para `pt*`, espanhol para `es*` (quando pronto), inglês para o resto.
 *
 * Os textos ficam perto de quem usa, em `src/i18n/<área>.ts`, com `texts({ pt, en, es })`: o
 * TypeScript exige que o inglês e o espanhol tenham as mesmas chaves (e parâmetros) do português.
 */
export const LANGS = ["pt", "en", "es", "fr"] as const;
/**
 * O espanhol é opção (detecção pelo aparelho e Configurações) desde que o conteúdo dele existe
 * (src/data/es; docs/planos/versao-espanhol.md). Com `false`, só quem grava "es" à mão o vê.
 */
export const SPANISH_READY = true;
/**
 * O francês tem a interface e o conteúdo da Aventura, do Détente, da Torre e do Grande Livro
 * (src/data/fr, src/data/livro/fr.json), mas o servidor (salas, liga, ranking, Construtor, tema da
 * IA, avisos) ainda não: com
 * `false`, só quem grava "fr" à mão o vê.
 */
export const FRENCH_READY = false;
const READY: Record<Lang, boolean> = {
  pt: true,
  en: true,
  es: SPANISH_READY,
  fr: FRENCH_READY,
};
/** Idioma do conteúdo que vem no app (fases, Détente, Torre, Livro): o próprio idioma em uso. */
export const contentLang = (): Lang => lang();
/**
 * O servidor em francês (salas, liga, ranking diário, Construtor, tema da IA, perfil público):
 * código pronto, mas Functions, regras e dicionário do Construtor ainda não foram publicados. Com
 * `false`, quem joga em francês usa os do inglês. Num aparelho de teste,
 * `localStorage["wordquest.frServer"]` = "1" liga (depois da publicação, antes de liberar o idioma).
 */
export const FRENCH_SERVER_READY: boolean = false;
let frenchServerForced: boolean | undefined;
/** Só para testes: liga ou desliga o servidor em francês (`undefined` volta ao padrão). */
export const setFrenchServer = (on: boolean | undefined) => {
  frenchServerForced = on;
};
export function frenchServerReady(): boolean {
  if (frenchServerForced !== undefined) return frenchServerForced;
  if (FRENCH_SERVER_READY) return true;
  try {
    return localStorage.getItem("wordquest.frServer") === "1";
  } catch {
    return false;
  }
}
/** Idioma usado com o servidor: o do jogo, menos o francês enquanto o servidor dele não está no ar. */
export type ServerLang = Lang;
export const serverLangOf = (l: Lang): ServerLang =>
  l === "fr" && !frenchServerReady() ? "en" : l;
export const serverLang = (): ServerLang => serverLangOf(lang());
/** Artes com texto (fitas, banners): o francês ainda não tem as suas e usa as do inglês. */
export const artLang = (): Exclude<Lang, "fr"> =>
  lang() === "fr" ? "en" : (lang() as Exclude<Lang, "fr">);
/** Idiomas que o jogador pode escolher nas Configurações. */
export const choosableLangs = (): Lang[] =>
  LANGS.filter((l) => READY[l] || lang() === l);
export type Lang = (typeof LANGS)[number];
/** Chave no localStorage (síncrono: o idioma precisa estar certo já na primeira tela). */
export const LANG_KEY = "wordquest.lang";

const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);

/**
 * Idioma do aparelho: português para `pt*`, espanhol para `es*` (quando pronto) e inglês para o resto.
 */
export function deviceLang(): Lang {
  const list =
    typeof navigator === "undefined"
      ? []
      : [...(navigator.languages ?? []), navigator.language];
  const first = list.find(Boolean) ?? "pt-BR";
  const tag = first.toLowerCase();
  if (tag.startsWith("pt")) return "pt";
  if (tag.startsWith("es") && SPANISH_READY) return "es";
  if (tag.startsWith("fr") && FRENCH_READY) return "fr";
  return "en";
}

function stored(): Lang | undefined {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return isLang(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

let current: Lang | undefined;
/** De onde veio o idioma desta abertura: gravado antes (escolha ou abertura anterior) ou do aparelho. */
let origin: "saved" | "device" | undefined;
/** Idioma em uso. */
export function lang(): Lang {
  if (current) return current;
  const saved = stored();
  origin = saved ? "saved" : "device";
  return (current = saved ?? deviceLang());
}
/** `device` só na primeira abertura com idioma (o app ainda não tinha gravado nenhum). */
export const langOrigin = () => (lang(), origin);
/** Idioma principal do aparelho ("en", "es", "pt"…), sem região: diz quem cai no inglês. */
export function deviceLanguage() {
  const tag =
    typeof navigator === "undefined"
      ? ""
      : (navigator.languages?.[0] ?? navigator.language ?? "");
  return tag.split("-")[0].toLowerCase() || "unknown";
}
/** Troca feita nas Configurações: o idioma anterior fica guardado até a próxima abertura medir. */
const CHANGED_KEY = "wordquest.langFrom";
/** Locale para `Intl` (datas, números, ordenação). */
export const locale = () => LOCALES[lang()];
const LOCALES: Record<Lang, string> = {
  pt: "pt-BR",
  en: "en-US",
  es: "es-419",
  fr: "fr-FR",
};

/**
 * Grava o idioma escolhido. Quem troca pelo app recarrega a página em seguida (`changeLang`); os
 * testes usam isto direto.
 */
export function setLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* Sem armazenamento: vale só nesta sessão. */
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = htmlLang(l);
    document.title = TITLES[l];
  }
}
export const htmlLang = (l: Lang) => HTML_LANGS[l];
const HTML_LANGS: Record<Lang, string> = {
  pt: "pt-BR",
  en: "en",
  es: "es-419",
  fr: "fr",
};
/** Logo com o subtítulo do idioma ("A Jornada das Palavras", "The Word Journey", "La Jornada de las Palabras"). */
export const logoSrc = () => LOGOS[lang()];
const LOGOS: Record<Lang, string> = {
  pt: "/art/wordquest-logo-v1.webp",
  en: "/art/wordquest-logo-en-v1.webp",
  es: "/art/wordquest-logo-es-v1.webp",
  // Ainda sem logo com o subtítulo em francês: usa o do inglês.
  fr: "/art/wordquest-logo-en-v1.webp",
};
/** Título da aba (o do index.html é o do português). */
const TITLES: Record<Lang, string> = {
  pt: "WordQuest — A Jornada das Palavras",
  en: "WordQuest — The Word Journey",
  es: "WordQuest — La Jornada de las Palabras",
  fr: "WordQuest — Le Voyage des Mots",
};

/** Troca o idioma pelo app: grava e reabre na tela inicial, já com o conteúdo do idioma novo. */
export function changeLang(l: Lang) {
  if (l === lang()) return;
  try {
    localStorage.setItem(CHANGED_KEY, lang());
  } catch {
    /* Sem armazenamento: a troca não é medida. */
  }
  setLang(l);
  location.assign("/");
}

/**
 * Idioma de antes da troca feita nas Configurações (o app recarrega ao trocar, então a medição é
 * feita na abertura seguinte). Devolve uma vez só.
 */
export function consumeLangChange(): Lang | undefined {
  try {
    const from = localStorage.getItem(CHANGED_KEY);
    localStorage.removeItem(CHANGED_KEY);
    return isLang(from) && from !== lang() ? from : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Textos de uma área em cada idioma. Devolve um objeto que lê o idioma em uso a cada acesso
 * (os testes trocam de idioma sem recarregar os módulos). Valores podem ser texto ou funções
 * (`(n: number) => string`) para plurais e parâmetros.
 */
export function texts<T extends object>(d: {
  pt: T;
  en: NoInfer<T>;
  es: NoInfer<T>;
  fr: NoInfer<T>;
}): T {
  return new Proxy(d.pt, {
    get: (_, key) => d[lang()][key as keyof T],
  });
}

/** Escolhe entre textos soltos (para casos de uma linha só). */
export const tr = <T>(pt: T, en: T, es: T, fr: T): T =>
  ({ pt, en, es, fr })[lang()];

/** Plural simples: `plural(n, "moeda", "moedas")`. */
export const plural = (n: number, one: string, many: string) =>
  n === 1 ? one : many;

/** Número formatado no idioma em uso (1.234 / 1,234). */
export const num = (n: number) => n.toLocaleString(locale());
