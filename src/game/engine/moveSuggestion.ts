import { positions } from "./grid";
import { rankBefore, starterRank } from "./starterRank";
import type { Puzzle, PuzzleWord, Session } from "./types";
import { PuzzleValidator } from "./validator";

/**
 * Jogada que a assistência automática sugere quando o jogador fica parado (como nos jogos de
 * combinar). Só o tipo `place` é gerado hoje; os outros ficam declarados para quando a assistência
 * também souber sugerir confirmar uma palavra pronta, tirar letras erradas ou trocar o banco.
 */
export type Suggestion =
  | {
      kind: "place";
      wordId: string;
      /** Peça do banco com a letra certa para `cell`. */
      tile: string;
      cell: string;
      /** A palavra ainda pode mostrar uma letra (limite de revelação; ver `revealLimit`). */
      revealable: boolean;
    }
  | { kind: "confirm"; wordId: string }
  | { kind: "remove"; wordId: string; cell: string }
  | { kind: "swap" };
export type PlaceSuggestion = Extract<Suggestion, { kind: "place" }>;

/**
 * Quantas letras a assistência pode mostrar numa palavra: 1 (2 com 6 letras ou mais), e sempre
 * menos que as casas vazias, para que ela nunca entregue a palavra inteira.
 */
export const revealLimit = (length: number, empty: number) =>
  Math.max(0, Math.min(length >= 6 ? 2 : 1, empty - 1));

type Candidate = {
  word: PuzzleWord;
  cell: string;
  tile: string;
  covered: number;
  closes: boolean;
  rank: number[];
  revealable: boolean;
};

const bankOf = (session: Session) => {
  const bank = new Map<string, string[]>();
  for (const id of session.rack) {
    const t = session.tiles[id];
    if (t && !t.joker) bank.set(t.letter, [...(bank.get(t.letter) ?? []), id]);
  }
  return bank;
};

function candidate(
  word: PuzzleWord,
  session: Session,
  bank: Map<string, string[]>,
  revealed: ReadonlyMap<string, number> | null,
): Candidate | undefined {
  if (PuzzleValidator.correct(word, session)) return undefined;
  const left = new Map([...bank].map(([l, ids]) => [l, ids.length]));
  const cells = positions(word);
  let first: { cell: string; letter: string } | undefined;
  let covered = 0;
  let empty = 0;
  for (const c of cells) {
    if (session.letters[c.key]) continue;
    empty++;
    const n = left.get(c.letter) ?? 0;
    if (!n) continue;
    left.set(c.letter, n - 1);
    covered++;
    first ??= { cell: c.key, letter: c.letter };
  }
  if (!first) return undefined;
  return {
    word,
    cell: first.cell,
    tile: bank.get(first.letter)![0],
    covered,
    closes: covered === empty,
    rank: starterRank(cells.length, empty),
    revealable:
      !revealed ||
      (revealed.get(word.id) ?? 0) < revealLimit(cells.length, empty),
  };
}

/** Palavras que o banco fecha inteiras primeiro (ordem de `starterRank`), depois a que mais cobre. */
const better = (a: Candidate, b: Candidate) =>
  a.closes !== b.closes
    ? a.closes
    : a.closes
      ? rankBefore(a.rank, b.rank)
      : a.covered > b.covered;

/**
 * Melhor jogada `place`: uma casa vazia cuja letra o jogador TEM no banco (o curinga não conta).
 * - `prefer`: a palavra que o jogador escolheu vem primeiro, se tiver jogada que ainda pode ser
 *   mostrada;
 * - `revealed`: letras já mostradas por palavra; as que chegaram ao limite só são devolvidas (com
 *   `revealable: false`) quando nenhuma outra tem jogada. `null` ignora o limite (tutorial).
 * Pura: não lê React nem armazenamento.
 */
export function moveSuggestion(
  puzzle: Puzzle,
  session: Session,
  opts: { prefer?: string; revealed?: ReadonlyMap<string, number> | null } = {},
): PlaceSuggestion | undefined {
  const bank = bankOf(session);
  const revealed =
    opts.revealed === undefined ? new Map<string, number>() : opts.revealed;
  let best: Candidate | undefined;
  let fallback: Candidate | undefined;
  for (const w of puzzle.words) {
    const c = candidate(w, session, bank, revealed);
    if (!c) continue;
    if (!c.revealable) {
      if (!fallback || better(c, fallback)) fallback = c;
      continue;
    }
    if (opts.prefer === w.id) {
      best = c;
      break;
    }
    if (!best || better(c, best)) best = c;
  }
  const pick = best ?? fallback;
  return (
    pick && {
      kind: "place",
      wordId: pick.word.id,
      tile: pick.tile,
      cell: pick.cell,
      revealable: pick.revealable,
    }
  );
}

/** A sugestão ainda vale: a casa está vazia e a peça continua no banco. */
export const suggestionValid = (s: Suggestion, session: Session) =>
  s.kind === "place"
    ? !session.letters[s.cell] && session.rack.includes(s.tile)
    : true;
