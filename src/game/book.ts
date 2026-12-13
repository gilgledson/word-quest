/**
 * Grande Livro das Palavras (docs/planos/livro-palavras.md): cada palavra que o jogador fecha na
 * Aventura, no Diário ou na Torre fica registrada uma vez por idioma, para sempre.
 *
 * Este módulo é puro (sem React, sem armazenamento): chave canônica, modo elegível, registro,
 * merge entre aparelhos, marcos alcançados e migração do `wordsFound` antigo. O catálogo de cada
 * idioma (coleção, raridade e pista de cada palavra) vem de src/data/livro/<idioma>.json, gerado por
 * scripts/livro-palavras.mjs; coleção e raridade nunca são gravadas no jogador.
 */
import type { Lang } from "../i18n";

/** Primeira descoberta: dia (desde 1/1/2026; 0 = desconhecido, "antes desta atualização") e origem. */
export type BookEntry = [day: number, src: string];

export interface BookState {
  v: 1;
  words: Partial<Record<Lang, Record<string, BookEntry>>>;
  /** Recompensas alcançadas (nunca saem), ex. "pt:m:25", "pt:c:animals", "pt:first:epic". */
  earned: string[];
  /** Recompensas resgatadas (nunca saem). */
  claimed: string[];
  /** Marcos de primeira vez já vistos (onboarding, first_open…). */
  seen: string[];
  /** Migração do `wordsFound`: cada parte marca quando terminou (a Torre pode falhar e repetir). */
  migrated?: { adv?: 1; tower?: 1 };
  /** Presente de boas-vindas dos jogadores antigos (calculado uma vez, ao fim da migração). */
  gift?: BookGift;
}
export interface BookGift {
  coins: number;
  /** Por idioma: marcos de contagem até este número já pagos pelo presente. */
  covers: Partial<Record<Lang, number>>;
  claimed?: true;
}

/** Catálogo de um idioma (src/data/livro/<idioma>.json). */
export interface BookCatalog {
  v: 1;
  lang: Lang;
  collections: string[];
  /** Ids dos mundos da Aventura (prefixo dos ids das fases). */
  worlds: string[];
  /** PALAVRA → [índice da coleção, raridade 0–4, pista]. */
  words: Record<string, [number, number, string]>;
}

export const BOOK_LANGS: Lang[] = ["pt", "es", "en"];
export const RARITY = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
} as const;
export const emptyBook = (): BookState => ({
  v: 1,
  words: {},
  earned: [],
  claimed: [],
  seen: [],
});

// ---------------------------------------------------------------- chave

/**
 * Chave canônica da palavra: maiúsculas, sem acento, só letras (o Ñ fica, como no motor:
 * engine/grid.ts → normalize). Mesma regra de scripts/livro-palavras.mjs (bookKey).
 */
export const bookKey = (word: string) =>
  String(word)
    .normalize("NFC")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/(?<![nN])̃|[̀-̂̄-ͯ]/g, "")
    .normalize("NFC")
    .replace(/[^A-ZÑ]/g, "");

/**
 * Respostas antigas gravadas sem o Ñ em duas variantes do espanhol (corrigidas no conteúdo em
 * 13/12/2026). Só valem para o espanhol: nenhuma das duas é palavra em outro idioma do jogo.
 */
export const BOOK_ALIASES: Partial<Record<Lang, Record<string, string>>> = {
  es: { DANAR: "DAÑAR", LENA: "LEÑA" },
};
export const canonical = (lang: Lang, word: string) => {
  const k = bookKey(word);
  return BOOK_ALIASES[lang]?.[k] ?? k;
};

// ---------------------------------------------------------------- modo

export type BookMode = "adventure" | "daily" | "tower";
/** Lista branca: um modo novo fica fora do livro até entrar aqui. */
export const BOOK_MODES: ReadonlySet<BookMode> = new Set([
  "adventure",
  "daily",
  "tower",
]);
export interface BookModeContext {
  daily: boolean;
  casual: boolean;
  online?: boolean;
  towerFloor?: number;
  /** A grade é uma fase da campanha (id de `levels` do idioma). */
  adventure: boolean;
}
export function bookMode(c: BookModeContext): BookMode | null {
  if (c.online) return null;
  if (c.towerFloor !== undefined) return "tower";
  if (c.daily) return "daily";
  if (!c.casual && c.adventure) return "adventure";
  return null;
}
/** Origem gravada na entrada: "a:vila-3", "d:vila-3" (Diário), "t:6" (andar). */
export const bookSource = (
  mode: BookMode,
  puzzleId: string,
  towerFloor?: number,
) =>
  mode === "tower"
    ? `t:${towerFloor}`
    : `${mode === "daily" ? "d" : "a"}:${puzzleId}`;

const EPOCH = Date.UTC(2026, 0, 1);
/** Dia da descoberta (1 = 1/1/2026) a partir de AAAA-MM-DD; 0 se não der para ler. */
export function bookDay(date: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return 0;
  const d = Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - EPOCH) / 864e5) + 1;
  return d > 0 ? d : 0;
}
export const dayDate = (day: number) =>
  day > 0 ? new Date(EPOCH + (day - 1) * 864e5).toISOString().slice(0, 10) : "";

// ---------------------------------------------------------------- registro

/** Registra as palavras ainda inéditas no idioma; devolve o livro novo e as chaves que entraram. */
export function recordBookWords(
  book: BookState | undefined,
  lang: Lang,
  words: string[],
  src: string,
  day: number,
): { book: BookState; added: string[] } {
  const base = book ?? emptyBook();
  const mine = base.words[lang] ?? {};
  const added: string[] = [];
  const next = { ...mine };
  for (const w of words) {
    const k = canonical(lang, w);
    if (!k || next[k]) continue;
    next[k] = [day, src];
    added.push(k);
  }
  if (!added.length) return { book: base, added };
  return {
    book: { ...base, words: { ...base.words, [lang]: next } },
    added,
  };
}

// ---------------------------------------------------------------- marcos

/** Marcos de contagem: 5, 10, 25, 50, 75, 100 e depois a cada 25. */
export function countMilestones(upTo: number) {
  const steps = [5, 10, 25, 50, 75, 100];
  for (let n = 125; n <= upTo; n += 25) steps.push(n);
  return steps.filter((n) => n <= upTo);
}
export const nextCountMilestone = (count: number) => {
  for (const n of [5, 10, 25, 50, 75, 100]) if (n > count) return n;
  return (Math.floor(count / 25) + 1) * 25;
};

/** Palavras do idioma que existem no catálogo ativo (as outras ficam em "Outras descobertas"). */
export function catalogued(book: BookState | undefined, cat: BookCatalog) {
  return Object.keys(book?.words[cat.lang] ?? {}).filter((k) => cat.words[k]);
}

/**
 * Acrescenta a `earned` o que o jogador já alcançou no idioma, a partir das descobertas que estão
 * no catálogo ativo. Nunca tira nada: o que foi alcançado e não resgatado continua pendente mesmo
 * se o catálogo crescer ou encolher; coleção sem palavras nunca conta.
 */
export function refreshEarned(
  book: BookState | undefined,
  cat: BookCatalog | undefined,
): BookState | undefined {
  if (!book || !cat) return book;
  const l = cat.lang;
  const found = new Set(catalogued(book, cat));
  const ids = countMilestones(found.size).map((n) => `${l}:m:${n}`);
  const totals = cat.collections.map(() => 0);
  const got = cat.collections.map(() => 0);
  let epic = false;
  let legendary = false;
  for (const [k, [c, r]] of Object.entries(cat.words)) {
    totals[c]++;
    if (!found.has(k)) continue;
    got[c]++;
    if (r >= RARITY.epic) epic = true;
    if (r >= RARITY.legendary) legendary = true;
  }
  cat.collections.forEach((c, i) => {
    if (totals[i] > 0 && got[i] === totals[i]) ids.push(`${l}:c:${c}`);
  });
  if (epic) ids.push(`${l}:first:epic`);
  if (legendary) ids.push(`${l}:first:legendary`);
  const have = new Set(book.earned);
  const fresh = ids.filter((id) => !have.has(id));
  return fresh.length ? { ...book, earned: [...book.earned, ...fresh] } : book;
}

// ---------------------------------------------------------------- merge

const known = (e: BookEntry) => e[0] > 0;
/** A entrada que fica: data conhecida vence a desconhecida; depois a mais antiga; depois a origem. */
export function pickEntry(a: BookEntry, b: BookEntry): BookEntry {
  if (known(a) !== known(b)) return known(a) ? a : b;
  if (a[0] !== b[0]) return a[0] < b[0] ? a : b;
  return a[1] <= b[1] ? a : b;
}
const unionSorted = (a: string[], b: string[]) =>
  [...new Set([...a, ...b])].sort();

function mergeGift(a?: BookGift, b?: BookGift): BookGift | undefined {
  if (!a || !b) return a ?? b;
  const covers: BookGift["covers"] = {};
  for (const l of BOOK_LANGS) {
    const n = Math.max(a.covers[l] ?? 0, b.covers[l] ?? 0);
    if (n) covers[l] = n;
  }
  // Resgatado congela o valor pago; entre dois iguais (ambos ou nenhum resgatado), o maior.
  const coins =
    a.claimed && !b.claimed
      ? a.coins
      : b.claimed && !a.claimed
        ? b.coins
        : Math.max(a.coins, b.coins);
  return {
    coins,
    covers,
    ...(a.claimed || b.claimed ? { claimed: true as const } : {}),
  };
}

/** Junta dois livros (aparelhos diferentes). Determinístico: a ordem dos argumentos não importa. */
export function mergeBook(
  a: BookState | undefined,
  b: BookState | undefined,
): BookState | undefined {
  if (!a || !b) return a ?? b;
  const words: BookState["words"] = {};
  for (const l of BOOK_LANGS) {
    const x = a.words[l] ?? {};
    const y = b.words[l] ?? {};
    const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])].sort();
    if (!keys.length) continue;
    words[l] = Object.fromEntries(
      keys.map((k) => [
        k,
        x[k] && y[k] ? pickEntry(x[k], y[k]) : (x[k] ?? y[k]),
      ]),
    );
  }
  const migrated = {
    ...(a.migrated?.adv || b.migrated?.adv ? { adv: 1 as const } : {}),
    ...(a.migrated?.tower || b.migrated?.tower ? { tower: 1 as const } : {}),
  };
  const gift = mergeGift(a.gift, b.gift);
  return {
    v: 1,
    words,
    earned: unionSorted(a.earned, b.earned),
    claimed: unionSorted(a.claimed, b.claimed),
    seen: unionSorted(a.seen, b.seen),
    ...(Object.keys(migrated).length ? { migrated } : {}),
    ...(gift ? { gift } : {}),
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];

/** Lê um livro vindo da nuvem; descarta o que estiver malformado (nunca lança). */
export function parseBook(raw: unknown): BookState | undefined {
  if (!isRecord(raw) || raw.v !== 1) return undefined;
  const words: BookState["words"] = {};
  if (isRecord(raw.words))
    for (const l of BOOK_LANGS) {
      const list = raw.words[l];
      if (!isRecord(list)) continue;
      const out: Record<string, BookEntry> = {};
      for (const [k, e] of Object.entries(list))
        if (
          Array.isArray(e) &&
          Number.isInteger(e[0]) &&
          e[0] >= 0 &&
          typeof e[1] === "string" &&
          k === bookKey(k) &&
          k
        )
          out[k] = [e[0], e[1]];
      if (Object.keys(out).length) words[l] = out;
    }
  const m = isRecord(raw.migrated) ? raw.migrated : {};
  const migrated = {
    ...(m.adv === 1 ? { adv: 1 as const } : {}),
    ...(m.tower === 1 ? { tower: 1 as const } : {}),
  };
  let gift: BookGift | undefined;
  if (isRecord(raw.gift) && Number.isInteger(raw.gift.coins)) {
    const covers: BookGift["covers"] = {};
    if (isRecord(raw.gift.covers))
      for (const l of BOOK_LANGS) {
        const n = raw.gift.covers[l];
        if (Number.isInteger(n) && (n as number) > 0) covers[l] = n as number;
      }
    gift = {
      coins: Math.max(0, Math.min(GIFT_MAX, raw.gift.coins as number)),
      covers,
      ...(raw.gift.claimed === true ? { claimed: true as const } : {}),
    };
  }
  return {
    v: 1,
    words,
    earned: strings(raw.earned),
    claimed: strings(raw.claimed),
    seen: strings(raw.seen),
    ...(Object.keys(migrated).length ? { migrated } : {}),
    ...(gift ? { gift } : {}),
  };
}

// ---------------------------------------------------------------- migração

/** Presente de boas-vindas: 10 moedas a cada 25 palavras migradas, no máximo 200. */
export const GIFT_MAX = 200;
export const giftCoins = (migratedWords: number) =>
  Math.min(GIFT_MAX, Math.floor(migratedWords / 25) * 10);

/** Fases da Aventura: o prefixo do id diz o idioma (vila-3 → pt, village-3 → en, aldea-3 → es). */
export function langOfLevel(
  id: string,
  catalogs: Partial<Record<Lang, BookCatalog>>,
): Lang | undefined {
  const world = /^([a-z]+)-\d+$/.exec(id)?.[1];
  if (!world) return undefined;
  const hits = BOOK_LANGS.filter((l) => catalogs[l]?.worlds.includes(world));
  return hits.length === 1 ? hits[0] : undefined;
}

/**
 * Parte da Aventura (inclui o Diário, que grava pelo id da fase): cada palavra entra no idioma da
 * fase, só se existir no catálogo desse idioma, com data desconhecida. Só faz união.
 */
export function migrateAdventure(
  book: BookState | undefined,
  wordsFound: Record<string, string[]>,
  catalogs: Partial<Record<Lang, BookCatalog>>,
): BookState {
  let b = book ?? emptyBook();
  if (b.migrated?.adv) return b;
  for (const [id, list] of Object.entries(wordsFound)) {
    const l = langOfLevel(id, catalogs);
    const cat = l && catalogs[l];
    if (!l || !cat) continue;
    const ok = list.filter((w) => cat.words[canonical(l, w)]);
    b = recordBookWords(b, l, ok, `a:${id}`, 0).book;
  }
  return { ...b, migrated: { ...b.migrated, adv: 1 } };
}

/** Grade da Torre reconstruída para (andar, tentativa) num idioma. */
export type TowerGridOf = (
  lang: Lang,
  floor: number,
  attempt: number,
) => { words: { answer: string }[] } | undefined;

/**
 * Parte da Torre: os ids (torre-<andar>-<tentativa>) são iguais nos três idiomas. A grade jogada é
 * reconstruída pela semente em cada idioma; o registro só entra no idioma cuja grade contém TODAS
 * as palavras dele (nenhum ou mais de um idioma: ambíguo, fica de fora para sempre).
 */
export function migrateTower(
  book: BookState | undefined,
  wordsFound: Record<string, string[]>,
  gridOf: TowerGridOf | undefined,
  catalogs: Partial<Record<Lang, BookCatalog>>,
): BookState {
  let b = book ?? emptyBook();
  if (b.migrated?.tower) return b;
  if (gridOf)
    for (const [id, list] of Object.entries(wordsFound)) {
      const m = /^torre-(\d+)-(\d+)$/.exec(id);
      if (!m || !list.length) continue;
      const floor = +m[1];
      const attempt = +m[2];
      const fits = BOOK_LANGS.filter((l) => {
        const grid = gridOf(l, floor, attempt);
        if (!grid) return false;
        const answers = new Set(grid.words.map((w) => canonical(l, w.answer)));
        return list.every((w) => answers.has(canonical(l, w)));
      });
      if (fits.length !== 1) continue;
      const l = fits[0];
      const cat = catalogs[l];
      const ok = list.filter((w) => cat?.words[canonical(l, w)]);
      b = recordBookWords(b, l, ok, `t:${floor}`, 0).book;
    }
  return { ...b, migrated: { ...b.migrated, tower: 1 } };
}

export const migrationDone = (b: BookState | undefined) =>
  !!b?.migrated?.adv && !!b?.migrated?.tower;

/**
 * Fecha a migração (só depois das duas partes): calcula o presente pelas palavras migradas (data
 * desconhecida) que estão no catálogo e dá como pagos os marcos de contagem até esse número em cada
 * idioma. Descobertas naturais feitas enquanto a migração esperava não entram no presente, e os
 * marcos acima do número migrado continuam a pagar normalmente. Roda uma vez (o presente fica).
 */
export function finalizeMigration(
  book: BookState,
  catalogs: Partial<Record<Lang, BookCatalog>>,
): BookState {
  if (!migrationDone(book) || book.gift) return book;
  const covers: BookGift["covers"] = {};
  let total = 0;
  const claimed = new Set(book.claimed);
  for (const l of BOOK_LANGS) {
    const cat = catalogs[l];
    const n = Object.entries(book.words[l] ?? {}).filter(
      ([k, e]) => e[0] === 0 && (!cat || cat.words[k]),
    ).length;
    if (!n) continue;
    covers[l] = n;
    total += n;
    for (const s of countMilestones(n)) claimed.add(`${l}:m:${s}`);
  }
  return {
    ...book,
    claimed: [...claimed].sort(),
    gift: { coins: giftCoins(total), covers },
  };
}
