/**
 * Palavras que entraram no Grande Livro na partida em andamento (só em memória): o selo "+1" da
 * jogada e a seção do resultado leem daqui. Não vai para o save; reabrir o app esquece.
 */
import { create } from "zustand";
import type { BookState } from "../../game/book";
import type { Lang } from "../../i18n";

interface BookSessionState {
  key?: string;
  words: string[];
}
export const useBookSession = create<BookSessionState>(() => ({ words: [] }));

/** Começa a contar uma partida nova. */
export function resetBookSession(key: string) {
  useBookSession.setState({ key, words: [] });
}

/** Palavras que estão em `after` e não estavam em `before` (no idioma); soma na partida. */
export function noteBookWords(
  key: string,
  lang: Lang,
  before: BookState | undefined,
  after: BookState | undefined,
): string[] {
  if (!after || before === after) return [];
  const had = before?.words[lang] ?? {};
  const added = Object.keys(after.words[lang] ?? {}).filter((w) => !had[w]);
  if (!added.length) return [];
  const s = useBookSession.getState();
  useBookSession.setState({
    key,
    words: [...(s.key === key ? s.words : []), ...added],
  });
  return added;
}
