/**
 * Construtor de Palavras: tipos do motor. Tudo aqui é dado puro (JSON), sem React nem Firebase,
 * para o mesmo motor rodar no aparelho (partida offline e bot) e na Cloud Function (duelo online).
 * Plano: docs/planos/construtor-palavras.md.
 */

export type BuilderLang = "pt" | "es" | "en" | "fr";
/** Casa especial: 2L/3L multiplicam a letra; 2P/3P multiplicam a palavra inteira. */
export type Premium = "2L" | "3L" | "2P" | "3P";
export type PremiumDensity = "none" | "light" | "classic";
export type BotLevel =
  "iniciante" | "facil" | "intermediario" | "dificil" | "especialista";
/**
 * Quando a partida acaba pelo saco de letras:
 * - `bag_empty`: assim que o saco esvazia;
 * - `bag_empty_and_rack_empty` (padrão): saco vazio e alguém sem peças na mão;
 * - `bag_empty_final_round`: saco vazio, e cada jogador ainda tem mais uma vez.
 */
export type EndCondition =
  "bag_empty" | "bag_empty_and_rack_empty" | "bag_empty_final_round";
export type PresetId = "tutorial" | "rapida" | "facil" | "normal" | "avancada";

export interface BuilderConfig {
  lang: BuilderLang;
  /** 1 = praticar sozinho, 2 = contra bot ou contra alguém. */
  players: 1 | 2;
  boardSize: number;
  /** Total da partida: peça do centro + mãos + saco. Nada cria peças além disso. */
  totalTiles: number;
  rackSize: number;
  minWordLength: number;
  /** Segundos por turno (null = sem relógio). */
  turnSeconds: number | null;
  /** Bônus por usar a mão inteira (rackSize peças) numa jogada. */
  fullRackBonus: number;
  /**
   * Bônus de combinação: pontos extras por palavra a mais formada na mesma jogada (2 palavras →
   * 1×, 3 palavras → 2×). Opcional: partidas antigas, sem o campo, ficam sem o bônus.
   */
  multiWordBonus?: number;
  /** Turnos seguidos sem pontuar (passar e trocar contam) que encerram a partida. */
  maxScorelessTurns: number;
  endCondition: EndCondition;
  /** Descontar as letras que sobraram na mão no fim (desligado na 1ª versão). */
  rackPenalty: boolean;
  premiums: PremiumDensity;
  difficulty: BotLevel;
  /** Destaca de leve as casas vizinhas às letras do tabuleiro (só ajuda visual). */
  connectHints: boolean;
  /** Consumíveis da loja (desligados no competitivo). */
  allowItems: boolean;
}

export interface Tile {
  /** Único na partida: "t0".."t69". */
  id: string;
  letter: string;
  points: number;
  /** No tabuleiro: quem pôs a peça (índice do jogador). Sem ele: a letra do centro ou partida antiga. */
  by?: number;
}

export interface Board {
  size: number;
  /** Peças confirmadas, por casa "linha,coluna". Uma peça confirmada nunca sai nem muda. */
  tiles: Record<string, Tile>;
  /** Casas especiais. Valem só para a peça que for posta nelas pela primeira vez. */
  premiums: Record<string, Premium>;
}

export interface Placement {
  tileId: string;
  row: number;
  col: number;
}

export type Direction = "H" | "V";

/** Uma sequência contínua de 2+ letras afetada por uma jogada. */
export interface FormedWord {
  /** Chave única por posição: "H:2,3:2,6". Duas palavras iguais em lugares diferentes têm chaves diferentes. */
  key: string;
  dir: Direction;
  start: [number, number];
  end: [number, number];
  text: string;
  cells: string[];
  valid: boolean;
  score: number;
}

export type MoveError =
  | "not_your_turn"
  | "finished"
  | "empty"
  | "not_in_rack"
  | "duplicate_tile"
  | "out_of_board"
  | "occupied"
  | "not_aligned"
  | "gap"
  | "disconnected"
  | "no_word"
  | "invalid_word"
  | "bag_too_small"
  | "bad_exchange";

export interface MoveRecord {
  player: number;
  kind: "play" | "pass" | "exchange" | "resign" | "timeout";
  /** Casas das peças novas (para destacar a última jogada do adversário). */
  cells?: string[];
  words?: { text: string; score: number }[];
  score: number;
  /** Bônus de combinação desta jogada (incluído em `score`). */
  combo?: number;
  count?: number;
}

/**
 * Motivo do fim: `bag` (saco e mão vazios / regra do saco), `scoreless` (turnos seguidos sem
 * pontuar), `board_full`, `board_blocked` (nenhuma casa de conexão aceita letra), `no_moves` (saco
 * vazio e ninguém tem jogada), `resign` e `timeout` (abandono pelo prazo).
 */
export type EndReason =
  | "bag"
  | "scoreless"
  | "board_full"
  | "board_blocked"
  | "no_moves"
  | "resign"
  | "timeout";

/** Resumo do fim (histórico e balanceamento). */
export interface EndSummary {
  reason: string;
  tilesUsed: number;
  bagLeft: number;
  emptyCells: number;
  fillPct: number;
  turns: number;
  scorelessTurns: number;
}

export interface PlayerStats {
  words: number;
  longestWord: string;
  bestMove: number;
  bestWord: { text: string; score: number } | null;
}

export interface BuilderState {
  config: BuilderConfig;
  board: Board;
  /** Ordem das próximas peças (privado: online fica só no servidor). */
  bag: Tile[];
  racks: Tile[][];
  scores: number[];
  stats: PlayerStats[];
  turn: number;
  turnNumber: number;
  rev: number;
  scorelessTurns: number;
  /** Saco vazio: cada um joga o que tem na mão, sem reposição. */
  finalPhase: boolean;
  /** Turnos que ainda restam na regra `bag_empty_final_round`. */
  finalTurnsLeft: number | null;
  status: "playing" | "finished";
  /** Índice do vencedor; -1 = empate; null = em andamento. */
  winner: number | null;
  endReason: EndReason | null;
  lastMove: MoveRecord | null;
  seed: string;
  /** Contador de embaralhamentos (troca de letras), para o sorteio seguir a semente. */
  shuffles: number;
  dictVersion: string;
  /** Turnos sem pontuar na partida toda (passar, trocar, tempo esgotado). */
  scorelessTotal?: number;
  /** Resumo gravado no fim. */
  summary?: EndSummary;
}

/** O que todo mundo pode ver: sem a ordem do saco, sem as mãos, sem a semente. */
export interface BuilderPublic {
  config: BuilderConfig;
  board: Board;
  bagCount: number;
  rackCounts: number[];
  scores: number[];
  stats: PlayerStats[];
  turn: number;
  turnNumber: number;
  rev: number;
  scorelessTurns: number;
  finalPhase: boolean;
  finalTurnsLeft: number | null;
  status: "playing" | "finished";
  winner: number | null;
  endReason: EndReason | null;
  lastMove: MoveRecord | null;
  dictVersion: string;
  totalTiles: number;
  summary?: EndSummary;
}

/** Validador de palavras (o dicionário de uma versão e idioma). */
export interface WordValidator {
  readonly version: string;
  has(word: string): boolean;
}
