import {
  economy,
  type BotLevel,
  type BotStyle,
  type Owner,
  type Puzzle,
  type PuzzleCell,
  type PuzzleWord,
  type Session,
} from "./types";
import { key, positions } from "./grid";
import { PuzzleValidator } from "./validator";
import { RackManager } from "./rack";
/**
 * Rodada atual do duelo curto (1 a `rounds`), ou undefined num duelo de grade inteira. Cada
 * rodada é uma vez do jogador e uma do oponente; `rngCount` conta as vezes do oponente.
 */
export function roundOf(s: Session) {
  const rounds = s.versus?.rounds;
  if (!rounds) return undefined;
  return { round: Math.min(rounds, s.versus.rngCount + 1), rounds };
}
/** O oponente fechou a última rodada do duelo curto (a vez voltou ao jogador). */
function roundsOver(s: Session) {
  const rounds = s.versus?.rounds;
  return !!rounds && s.versus.rngCount >= rounds && s.versus.turn === "p";
}
/** Duelo curto contra rival fácil: a mão do jogador sempre fecha uma palavra. */
export const easyDuel = (s: Session | undefined) =>
  !!s?.versus?.rounds && s.versus.level === "facil";
export class PuzzleEngine {
  readonly rack: RackManager;
  constructor(public puzzle: Puzzle) {
    const errors = PuzzleValidator.validate(puzzle);
    if (errors.length) throw new Error(errors.join("; "));
    this.rack = new RackManager(puzzle);
  }
  /** Nova partida: o jogo é sempre um duelo contra o oponente do nível dado. */
  start(
    seed: string,
    level: BotLevel,
    who: { style?: BotStyle; opponent?: string } = {},
    /** Tutorial: o jogador começa com exatamente as letras desta palavra. */
    firstWord?: PuzzleWord,
  ): Session {
    const created = this.rack.create(seed, level, who);
    const dealt = firstWord && this.rack.dealWord(created, firstWord);
    // A mão do oponente sai depois, do que sobrou na reserva.
    return this.rack.dealBot(dealt ?? created);
  }
  matrix(): PuzzleCell[] {
    const cells: PuzzleCell[] = Array.from(
      { length: this.puzzle.rows * this.puzzle.cols },
      (_, i) => {
        const row = Math.floor(i / this.puzzle.cols),
          col = i % this.puzzle.cols;
        return { kind: "blocked", key: key(row, col), row, col };
      },
    );
    for (const word of this.puzzle.words) {
      const clueIndex = word.clueRow * this.puzzle.cols + word.clueCol;
      const previous = cells[clueIndex];
      cells[clueIndex] = {
        kind: "clue",
        key: key(word.clueRow, word.clueCol),
        row: word.clueRow,
        col: word.clueCol,
        words: [...(previous.kind === "clue" ? previous.words : []), word],
      };
      for (const position of positions(word)) {
        const [row, col] = position.key.split(",").map(Number);
        const index = row * this.puzzle.cols + col;
        const previous = cells[index];
        cells[index] = {
          kind: "letter",
          key: position.key,
          row,
          col,
          solution: position.letter,
          wordIds: [
            ...(previous.kind === "letter" ? previous.wordIds : []),
            word.id,
          ],
        };
      }
    }
    return cells;
  }
  private word(id: string) {
    const word = this.puzzle.words.find((w) => w.id === id);
    if (!word) throw new Error("Palavra inexistente");
    return word;
  }
  /**
   * Nos duelos curtos contra rival fácil (o começo da Aventura), a mão do jogador sempre fecha
   * alguma palavra: vale depois da jogada dele (a reposição) e depois da do oponente (que pode ter
   * tomado as casas). A primeira fase média (rival médio) já não tem essa ajuda.
   */
  private firstDuelHand(s: Session) {
    return easyDuel(s) ? this.rack.keepCompletable(s) : s;
  }
  private refresh(s: Session | undefined, focus?: PuzzleWord) {
    return s && this.rack.ensurePlayable(s, focus);
  }
  /** Coloca a peça na casa indicada (arrastar) ou na primeira casa vazia da palavra. */
  insert(s: Session, wordId: string, tileId: string, cell?: string): Session {
    const word = this.word(wordId);
    return this.refresh(this.rack.place(s, word, tileId, cell), word) ?? s;
  }
  /** Arrasta uma letra pendente para outra casa não confirmada. */
  relocate(s: Session, wordId: string, from: string, to: string): Session {
    const word = this.word(wordId);
    return this.refresh(this.rack.move(s, word, from, to), word) ?? s;
  }
  remove(s: Session, focus?: PuzzleWord, at?: string) {
    return this.refresh(this.rack.remove(s, at), focus);
  }
  swap(s: Session, ids: string[], focus?: PuzzleWord, max?: number) {
    if (s.swapped) return undefined;
    const next = this.rack.swap(s, ids, focus, max);
    return next && this.refresh({ ...next, swapped: true }, focus);
  }
  /**
   * Item da loja "Mão nova": troca todas as peças do banco de uma vez. Não conta como a troca da vez
   * (a troca normal continua disponível).
   */
  newHand(s: Session, focus?: PuzzleWord) {
    const next = this.rack.newHand(s, focus);
    return next && this.refresh(next, focus);
  }
  /** Item da loja: curinga extra no banco. */
  addJoker(s: Session, focus?: PuzzleWord) {
    const next = this.rack.addJoker(s);
    return next && this.refresh(next, focus);
  }
  /** Item da loja: traz uma vogal da reserva para o banco. */
  takeLetter(s: Session, letter: string, focus?: PuzzleWord) {
    const next = this.rack.takeLetter(s, letter);
    return next && this.refresh(next, focus);
  }
  /** Quais destas letras o item consegue trazer agora. */
  takeable(s: Session, letters: string[]) {
    return this.rack.takeable(s, letters);
  }
  /**
   * Dica: coloca uma letra do banco do jogador na casa certa da palavra, ainda pendente; o ponto
   * (e o bônus, se fechar a palavra) vem quando ele confirma. Tenta a palavra indicada e, sem
   * letra que sirva nela, as outras.
   */
  hint(s: Session, wordId: string) {
    const first = this.word(wordId);
    for (const word of [
      first,
      ...this.puzzle.words.filter((w) => w !== first),
    ]) {
      const placed = this.rack.hint(s, word);
      if (placed) return this.refresh(placed, word);
    }
    return undefined;
  }
  /**
   * Fechar uma palavra vale o tamanho dela inteiro (1 ponto por letra, mesmo as colocadas antes
   * por qualquer jogador), mesmo que a jogada tenha acrescentado uma só letra. Como a letra nova
   * já está contada em `gained`, o bônus é o que falta para chegar a esse total; um cruzamento
   * que fecha duas palavras conta em cada uma.
   */
  private completionBonus(
    before: Session,
    after: Session,
    done: PuzzleWord[],
    gained: number,
  ) {
    if (!gained || !done.length) return 0;
    const fresh = new Set(
      after.locked.filter((k) => !before.locked.includes(k)),
    );
    const inDone = new Set(done.flatMap((w) => positions(w).map((c) => c.key)));
    const covered = [...fresh].filter((k) => inDone.has(k)).length;
    const total = done.reduce((n, w) => n + positions(w).length, 0);
    return (total - covered) * economy.letterPoint;
  }
  /**
   * Quanto fechar a palavra rende agora: 1 por letra, mais o extra das casas 2×/3× letra ainda
   * livres (o "+N ao completar" do painel).
   */
  wordValue(s: Session, word: PuzzleWord) {
    const cells = positions(word);
    const open = cells
      .filter((c) => !s.locked.includes(c.key))
      .map((c) => c.key);
    return (cells.length + this.rack.boostOf(open)) * economy.letterPoint;
  }
  /** Palavras totalmente confirmadas. */
  solved(s: Session) {
    return this.puzzle.words.filter((w) =>
      positions(w).every((c) => s.locked.includes(c.key)),
    );
  }
  /** O duelo acabou: a grade fechou ou, no duelo curto, as rodadas acabaram. */
  complete(s: Session) {
    return this.solved(s).length === this.puzzle.words.length || roundsOver(s);
  }
  /**
   * Quanto o ✓ renderia agora (letras, bônus de palavra completa e descontos), sem mudar a
   * sessão: `confirm` trabalha sobre uma cópia.
   */
  previewConfirm(s: Session, who: Owner = "p") {
    const r = this.confirm(s, who);
    return { gained: r.session.scores[who] - s.scores[who] };
  }
  /** Sem jogada possível, o oponente troca a mão e passa a vez. */
  exchangeBot(s: Session) {
    return this.rack.exchangeBot(s);
  }
  /** Jogada do bot: trava as casas pelo motor, repõe o banco e paga a palavra completa. */
  play(s: Session, cells: string[], who: Owner = "ai", limit = Infinity) {
    const before = new Set(this.solved(s).map((w) => w.id));
    const r = this.rack.playCells(s, cells, who, limit);
    if (!r) return undefined;
    const done = this.solved(r.session).filter((w) => !before.has(w.id));
    const completion = this.completionBonus(s, r.session, done, r.gained);
    r.session.scores[who] += completion;
    // Pontos além de 1 por letra: o resto das palavras fechadas e as casas 2×/3× letra.
    const bonus = completion + r.boost;
    return {
      session: this.firstDuelHand(
        this.rack.ensurePlayable(this.rack.topUpBot(r.session)),
      ),
      gained: r.gained,
      bonus,
    };
  }
  /**
   * ✓ do jogador ou do bot. Sem peças pendentes é "passar". Palavras que ficam completas
   * nesta jogada valem o tamanho inteiro; a letra da Dica não rende ponto nem esse bônus.
   */
  confirm(s: Session, who: Owner = "p") {
    const before = new Set(this.solved(s).map((w) => w.id));
    const result = this.rack.confirm(s, who);
    delete result.session.swapped;
    // Palavra fechada com uma letra da Dica desta jogada não rende o bônus de palavra inteira.
    const helped = new Set(
      (result.session.hinted ?? []).filter(
        (k) => result.session.locked.includes(k) && !s.locked.includes(k),
      ),
    );
    const done = this.solved(result.session).filter(
      (w) => !before.has(w.id) && !positions(w).some((c) => helped.has(c.key)),
    );
    const completion = this.completionBonus(
      s,
      result.session,
      done,
      result.gained,
    );
    result.session.scores[who] += completion;
    // Pontos além de 1 por letra: o resto das palavras fechadas e as casas 2×/3× letra.
    const bonus = completion + result.boost;
    return {
      // Ao concluir o turno o jogador recebe peças até voltar a cinco.
      session:
        who === "p"
          ? this.firstDuelHand(
              this.rack.ensurePlayable(this.rack.topUp(result.session)),
            )
          : this.rack.ensurePlayable(this.rack.topUp(result.session)),
      gained: result.gained,
      bonus,
      returned: result.returned,
      penalty: result.penalty,
      wrongCells: result.wrongCells,
      passed: result.pending === 0,
    };
  }
}
