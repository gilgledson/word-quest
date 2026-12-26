/**
 * Figurinhas novas do álbum: descobertas que o jogador ainda não viu numa página do álbum. Fica só
 * neste aparelho (localStorage): é um destaque visual, não progresso; perder isso não tira nada.
 *
 * `since` é o dia em que o álbum chegou a este aparelho: o que foi descoberto antes não aparece como
 * novo (senão um jogador antigo veria centenas de figurinhas "novas"). Descobertas migradas (dia 0)
 * nunca são novas.
 */
import { dayDate, type BookState } from "../../game/book";
import type { Lang } from "../../i18n";

const KEY = "wordquest.album.seen";

interface SeenLang {
  since: string;
  seen: string[];
}
type SeenData = Partial<Record<Lang, SeenLang>>;

/** Hoje (AAAA-MM-DD, hora local), o mesmo formato de `date` das partidas. */
export function localToday(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function read(): SeenData {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as SeenData) : {};
  } catch {
    return {};
  }
}
function write(data: SeenData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Sem espaço ou sem localStorage: o destaque some, nada mais.
  }
}

function langData(lang: Lang): SeenLang {
  const data = read();
  const cur = data[lang];
  if (cur && typeof cur.since === "string" && Array.isArray(cur.seen))
    return cur;
  const fresh = { since: localToday(), seen: [] };
  write({ ...data, [lang]: fresh });
  return fresh;
}

/** Figurinhas novas no idioma (descobertas desde `since` e ainda não vistas), mais recentes primeiro. */
export function newStickers(book: BookState | undefined, lang: Lang): string[] {
  const words = book?.words[lang];
  if (!words) return [];
  const { since, seen } = langData(lang);
  const viewed = new Set(seen);
  return Object.entries(words)
    .filter(([w, [day]]) => day > 0 && dayDate(day) >= since && !viewed.has(w))
    .sort(([a, x], [b, y]) => y[0] - x[0] || a.localeCompare(b))
    .map(([w]) => w);
}

/** Marca como vistas (a página que as mostra já foi aberta). */
export function markStickersSeen(lang: Lang, words: string[]) {
  if (!words.length) return;
  const cur = langData(lang);
  const seen = [...new Set([...cur.seen, ...words])];
  if (seen.length === cur.seen.length) return;
  write({ ...read(), [lang]: { since: cur.since, seen } });
}

/** Só para testes. */
export const resetAlbumSeen = () => localStorage.removeItem(KEY);
