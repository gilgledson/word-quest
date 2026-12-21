import type { Lang } from "../i18n";
import { isPortal } from "../services/platform";
import {
  casualPuzzles,
  casualThemes,
  levels,
  levelVariants,
} from "../data/catalog";
import {
  PuzzleEngine,
  economy,
  type Puzzle,
  type Session,
} from "./crossword-engine";
import { JOKER_ID } from "./engine/rack";
import { avatarOf } from "./avatars";
import type { OpponentProfile } from "./opponents";
import { onlineText as T } from "../i18n/online";

/**
 * Duelo ao vivo entre dois jogadores. A partida é a mesma do duelo contra o rival do jogo: quem
 * criou a sala ("host") ocupa o lado "p" e o convidado ("guest"), o lado "ai". O estado que vai
 * para o servidor é sempre o do ponto de vista do host; o convidado o enxerga espelhado (`flip`),
 * e assim cada um joga como "p" no próprio aparelho, com as telas e regras de sempre.
 */
export type OnlineRole = "host" | "guest";
/** Regras escolhidas por quem cria a sala. */
export interface RoomRules {
  /** Tempo máximo de cada jogada, em segundos (0 = sem limite). */
  turnSeconds: number;
  /** Moedas que cada um aposta (0 = sem aposta): quem vence leva as duas. */
  bet: number;
}
export const TURN_OPTIONS = [0, 30, 60, 120];
export const BET_OPTIONS = [0, 10, 25, 50, 100];
export const NO_RULES: RoomRules = { turnSeconds: 0, bet: 0 };
/** "30 s", "1 min", "2 min" ou "Sem limite". */
export const turnLabel = (seconds: number) =>
  !seconds ? T.noLimit : seconds < 60 ? `${seconds} s` : `${seconds / 60} min`;
/** Moedas que a aposta devolve a quem reservou `bet`: as duas na vitória, a sua no empate. */
export const betPayout = (bet: number, result: "win" | "draw" | "loss") =>
  result === "win" ? 2 * bet : result === "draw" ? bet : 0;
export interface OnlineSeat {
  uid: string;
  name: string;
  avatar: string;
  /** Moldura de perfil em uso (id de game/frames); o rival a vê no placar. */
  frame?: string;
  /** Assinante do WordQuest Plus: o rival vê o selo no rosto. */
  plus?: boolean;
}
export type OnlineStatus = "waiting" | "playing" | "finished" | "abandoned";
export interface OnlineRoom {
  code: string;
  puzzleId: string;
  /**
   * A grade da partida, gravada por quem cria a sala: o convidado joga exatamente ela, mesmo que
   * o catálogo dele (baixado em outra hora, ou de outra versão do app) seja diferente.
   */
  grid?: Puzzle;
  /**
   * Nome do tema quando a grade não é do catálogo (Crie seu tema): o amigo vê o nome sem ter o tema
   * no aparelho. Nas outras salas o tema sai da grade (`themeOfPuzzle`).
   */
  themeName?: string;
  /**
   * Idioma da grade (o de quem criou a sala). Os dois jogam a mesma grade, então as pistas ficam nesse
   * idioma para os dois; salas antigas não têm e são em português.
   */
  lang?: Lang;
  host: OnlineSeat;
  guest?: OnlineSeat;
  status: OnlineStatus;
  /** Número da jogada: sobe a cada vez confirmada (é o `versus.rngCount` do estado). */
  rev: number;
  /** Estado da partida do ponto de vista do host. */
  state: Session;
  /** Tempo por jogada e aposta (salas antigas não têm: sem limite e sem aposta). */
  rules?: RoomRules;
  /** Quem saiu, quando a partida foi abandonada. */
  left?: string;
  /**
   * Quem encerrou: o próprio `left` (saiu ou cancelou), o amigo (depois de esperar demais) ou
   * `ROOM_EXPIRED` (a sala ficou parada mais que `ROOM_EXPIRE_MS`, sem vencedor).
   */
  endedBy?: string;
  /**
   * De onde veio a partida: "busca" (Procurar oponente) ou, sem o campo, "codigo" (amigo
   * convidado pelo código). Vai na medição para separar os duelos entre pessoas.
   */
  source?: MatchSource;
  /**
   * Desafio direto (perfil de outro jogador, plano: docs/planos/perfil-jogador.md): só este jogador
   * pode entrar. A Function avisa o convidado e põe o desafio em `challenges/{uid}`.
   */
  invite?: { uid: string; name: string };
  /** Quando a sala foi criada (ms). */
  createdAt?: number;
  /** Último movimento na sala: criação, entrada do amigo, jogada ou encerramento (ms). */
  updatedAt?: number;
}

export type MatchSource = "busca" | "codigo";
/** Origem da partida (salas sem o campo são de código). */
export const roomSource = (
  room: Pick<OnlineRoom, "source"> | null | undefined,
) => room?.source ?? "codigo";

/** Idioma das pistas da sala (salas antigas: português). */
export const roomLang = (
  room: Pick<OnlineRoom, "lang"> | null | undefined,
): Lang => room?.lang ?? "pt";

/**
 * Duelo por turnos: cada um joga quando puder (pode fechar o app no meio). Quem está na vez tem
 * este prazo, contado da última jogada (ou da entrada do amigo); passou dele, perde a partida.
 */
export const TURN_DEADLINE_MS = 48 * 60 * 60 * 1000;
/** Sala em que ninguém entrou há mais que isto é encerrada sozinha (sem vencedor). */
export const ROOM_EXPIRE_MS = TURN_DEADLINE_MS;
/** `endedBy` de uma sala encerrada por ficar parada: ninguém ganha nem perde. */
export const ROOM_EXPIRED = "expirada";
/** `endedBy` de uma partida em que quem estava na vez passou do prazo: o outro vence. */
export const ROOM_TIMEOUT = "prazo";
/** `endedBy` de um desafio recusado pelo convidado: ninguém ganha nem perde (a aposta volta). */
export const ROOM_DECLINED = "recusado";
/** A sala acabou sem partida de verdade (parada ou desafio recusado): sem vencedor. */
export const endedWithoutMatch = (endedBy: string | undefined) =>
  endedBy === ROOM_EXPIRED || endedBy === ROOM_DECLINED;
/** A partida ainda não acabou (esperando o amigo ou em jogo). */
export const isLive = (room: Pick<OnlineRoom, "status"> | null | undefined) =>
  room?.status === "waiting" || room?.status === "playing";
/**
 * Sala esperando o amigo há mais que `ROOM_EXPIRE_MS` (ninguém entrou). Partida em jogo não expira:
 * vale o prazo de quem está na vez (`timedOutUid`). Salas sem horário não expiram.
 */
export const isExpired = (
  room: Pick<OnlineRoom, "status" | "createdAt" | "updatedAt">,
  now = Date.now(),
) => {
  const last = room.updatedAt ?? room.createdAt;
  return (
    room.status === "waiting" &&
    last !== undefined &&
    now - last > ROOM_EXPIRE_MS
  );
};
/** Quem está na vez numa partida em jogo (uid); fora de jogo, ninguém. */
export const turnUid = (
  room: Pick<OnlineRoom, "status" | "state" | "host" | "guest">,
) =>
  room.status !== "playing"
    ? undefined
    : room.state.versus.turn === "p"
      ? room.host.uid
      : room.guest?.uid;
/** Até quando (ms) quem está na vez pode jogar; fora de jogo (ou sala sem horário), sem prazo. */
export const deadlineOf = (
  room: Pick<OnlineRoom, "status" | "createdAt" | "updatedAt">,
) => {
  const last = room.updatedAt ?? room.createdAt;
  return room.status === "playing" && last !== undefined
    ? last + TURN_DEADLINE_MS
    : undefined;
};
/** Quem perdeu a vez por passar do prazo (e com ela a partida), ou ninguém. */
export const timedOutUid = (
  room: Pick<
    OnlineRoom,
    "status" | "state" | "host" | "guest" | "createdAt" | "updatedAt"
  >,
  now = Date.now(),
) => {
  const deadline = deadlineOf(room);
  return deadline !== undefined && now > deadline ? turnUid(room) : undefined;
};
/** Horas que ainda restam do prazo (arredondadas para cima, no mínimo 1). */
export const hoursLeft = (
  room: Pick<OnlineRoom, "status" | "createdAt" | "updatedAt">,
  now = Date.now(),
) => {
  const deadline = deadlineOf(room);
  return deadline === undefined
    ? undefined
    : Math.max(1, Math.ceil((deadline - now) / 3_600_000));
};
/** Como a partida está para este jogador, na lista "Minhas partidas". */
export type MatchState = "yourTurn" | "theirTurn" | "waiting" | "ended";
export const matchState = (
  room: OnlineRoom,
  uid: string,
  now = Date.now(),
): MatchState =>
  room.status === "waiting"
    ? isExpired(room, now)
      ? "ended"
      : "waiting"
    : room.status !== "playing" || timedOutUid(room, now)
      ? "ended"
      : turnUid(room) === uid
        ? "yourTurn"
        : "theirTurn";
/** A partida acabou porque o outro jogador saiu (e não por ficar parada): `uid` fica com a vitória. */
export const wonByForfeitOf = (
  room: OnlineRoom | null | undefined,
  uid: string | undefined,
) =>
  room?.status === "abandoned" &&
  !!uid &&
  !!room.left &&
  room.left !== uid &&
  !endedWithoutMatch(room.endedBy);

/** Grades que podem cair num duelo ao vivo: as da Aventura e as do Casual (do catálogo em uso). */
export const onlinePuzzles = () => [...levels, ...casualPuzzles];
export const onlinePuzzle = (id: string | undefined) =>
  onlinePuzzles().find((p) => p.id === id);
/**
 * Tamanhos de tabuleiro que quem cria a partida escolhe (colunas×linhas), do mais rápido ao mais
 * longo. As grades vêm da Aventura (e variantes) e dos temas do Casual, que têm grades em todos os
 * tamanhos (scripts/generate-casual-tema.mjs --rows/--cols).
 */
const board = <I extends string>(id: I, cols: number, rows: number) => ({
  id,
  cols,
  rows,
  /** Nome e duração no idioma em uso (lidos a cada acesso). */
  get nome() {
    return T.sizes[id].nome;
  },
  get tempo() {
    return T.sizes[id].tempo;
  },
});
export const BOARD_SIZES = [
  board("6x6", 6, 6),
  board("6x7", 6, 7),
  board("7x7", 7, 7),
  board("8x8", 8, 8),
] as const;
export type BoardSize = (typeof BOARD_SIZES)[number]["id"];
export const DEFAULT_BOARD: BoardSize = "7x7";
export const boardSize = (id: string | undefined) =>
  BOARD_SIZES.find((s) => s.id === id);
export const sizeOf = (p: Pick<Puzzle, "cols" | "rows">) =>
  BOARD_SIZES.find((s) => s.cols === p.cols && s.rows === p.rows)?.id;
/** Grades de um tamanho para o duelo: as da Aventura com as variantes e, no 8×10, as do Casual. */
export const boardPuzzles = (size: BoardSize) =>
  [...levels, ...levelVariants, ...casualPuzzles].filter(
    (p) => sizeOf(p) === size,
  );
/** A grade de uma sala: a que veio nela, ou (salas antigas) a do catálogo pelo id. */
export const roomPuzzle = (
  room: Pick<OnlineRoom, "puzzleId" | "grid"> | null | undefined,
) => room?.grid ?? onlinePuzzle(room?.puzzleId);
/** "Surpresa" sorteia entre todas as grades; os demais temas, só entre as do tema. */
export const SURPRISE_THEME = "surpresa";
export const onlineThemes = () => [
  { id: SURPRISE_THEME, nome: T.surprise, puzzles: onlinePuzzles() },
  ...casualThemes,
];
/** Grades de um tema; "Surpresa" num tamanho escolhido vale todas as grades desse tamanho. */
const themePool = (theme: string, size?: BoardSize) => {
  if (size && theme === SURPRISE_THEME) return boardPuzzles(size);
  const themes = onlineThemes();
  const all = (themes.find((t) => t.id === theme) ?? themes[0]).puzzles;
  return size ? all.filter((p) => sizeOf(p) === size) : all;
};
/** Tamanhos que o tema oferece (os temas do Casual têm grades em todos). */
export const themeSizes = (theme: string) =>
  BOARD_SIZES.filter((s) => themePool(theme, s.id).length > 0).map((s) => s.id);
/**
 * Sorteia a grade da partida dentro do tema e do tamanho escolhidos por quem cria a sala. Sem grade
 * do tamanho naquele tema, vale qualquer grade do tema.
 */
export const pickOnlinePuzzle = (
  theme: string,
  rand: () => number = Math.random,
  size?: BoardSize,
) => {
  const sized = themePool(theme, size);
  const pool = sized.length ? sized : themePool(theme);
  return pool[Math.floor(rand() * pool.length)];
};
/** Tema de uma grade (as da Aventura não têm tema). A sala não guarda o tema: ele sai da grade. */
export const themeOfPuzzle = (id: string | undefined) =>
  casualThemes.find((t) => t.puzzles.some((p) => p.id === id));
/** Nome do tema da sala: o que veio nela (tema da IA) ou o do catálogo pela grade. */
export const roomThemeName = (
  room: Pick<OnlineRoom, "puzzleId" | "themeName">,
) => room.themeName ?? themeOfPuzzle(room.puzzleId)?.nome;

/** Sem I, O, 0 e 1: o código é ditado e digitado, não pode confundir. */
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;
export const newCode = (rand: () => number = Math.random) =>
  Array.from(
    { length: CODE_LENGTH },
    () => CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)],
  ).join("");
/** Código como o jogador digitou: maiúsculas, sem espaços nem traços. */
export const cleanCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, CODE_LENGTH);
export const sessionKeyOf = (code: string) => `online:${code}`;

/**
 * Quem entra na sala joga primeiro: no duelo por turnos ele é quem está com o jogo aberto agora
 * (quem criou a sala pode ter saído do app enquanto esperava). Só antes da primeira jogada.
 */
export const guestStarts = (state: Session): Session =>
  state.versus.rngCount > 0
    ? state
    : { ...state, versus: { ...state.versus, turn: "ai" } };

/** Quantas partidas ao vivo o jogador acompanha ao mesmo tempo ("Minhas partidas"). */
export const MATCHES_MAX = 12;
interface WithMatches {
  onlineMatches?: string[];
  activeOnline?: string;
  botRooms?: Record<string, unknown>;
}
/**
 * Partidas ao vivo (no servidor) que o jogador acompanha, da mais recente para a mais antiga. A marca
 * antiga `activeOnline` (uma partida só) entra também, se for de uma sala do servidor.
 */
export const matchCodes = (p: WithMatches) => {
  const legacy =
    p.activeOnline && !p.botRooms?.[p.activeOnline] ? [p.activeOnline] : [];
  return [...new Set([...(p.onlineMatches ?? []), ...legacy])];
};
/** O jogador passa a acompanhar a partida (vai para o topo da lista). */
export const withMatch = <P extends WithMatches>(p: P, code: string): P =>
  p.onlineMatches?.[0] === code
    ? p
    : {
        ...p,
        onlineMatches: [
          code,
          ...(p.onlineMatches ?? []).filter((c) => c !== code),
        ].slice(0, MATCHES_MAX),
      };
/** A partida sai da lista (acabou e o jogador já viu, ou a sala sumiu). */
export const withoutMatch = <P extends WithMatches>(p: P, code: string): P =>
  !p.onlineMatches?.includes(code) && p.activeOnline !== code
    ? p
    : {
        ...p,
        onlineMatches: (p.onlineMatches ?? []).filter((c) => c !== code),
        activeOnline: p.activeOnline === code ? undefined : p.activeOnline,
      };

/** Partida nova: a mesma do duelo, sem o curinga (só um dos dois o receberia). */
export function startOnline(
  puzzleId: string,
  seed: string,
  grid?: Puzzle,
): Session {
  const puzzle = grid ?? onlinePuzzle(puzzleId);
  if (!puzzle) throw new Error("Grade inexistente");
  const s = new PuzzleEngine(puzzle).start(seed, "medio");
  const tiles = { ...s.tiles };
  delete tiles[JOKER_ID];
  return { ...s, tiles, supply: s.supply.filter((id) => id !== JOKER_ID) };
}

const other = (who: "p" | "ai") => (who === "p" ? "ai" : "p");
/**
 * Espelha a partida: troca as mãos, os donos das casas, os placares e a vez. Aplicar duas vezes
 * devolve o original. Os erros (`misses`) são de cada jogador e não viajam.
 */
export function flip(s: Session): Session {
  const { misses: _misses, swapped: _swapped, ...rest } = s;
  return {
    ...rest,
    rack: [...s.botRack],
    botRack: [...s.rack],
    owners: Object.fromEntries(
      Object.entries(s.owners).map(([k, who]) => [k, other(who)]),
    ),
    scores: { p: s.scores.ai, ai: s.scores.p },
    versus: { ...s.versus, turn: other(s.versus.turn) },
  };
}
/** O estado do servidor como este jogador o vê (ele é sempre "p"). */
export const toView = (state: Session, role: OnlineRole) =>
  role === "host" ? state : flip(state);
/** A partida deste jogador no formato do servidor. */
export const toShared = (view: Session, role: OnlineRole): Session => {
  const { misses: _misses, swapped: _swapped, ...clean } = view;
  return role === "host" ? clean : flip(clean);
};

export const roleOf = (
  room: OnlineRoom,
  uid: string,
): OnlineRole | undefined =>
  room.host.uid === uid
    ? "host"
    : room.guest?.uid === uid
      ? "guest"
      : undefined;
export const seatOf = (room: OnlineRoom, role: OnlineRole) =>
  role === "host" ? room.host : room.guest;
export const rivalSeat = (room: OnlineRoom, role: OnlineRole) =>
  role === "host" ? room.guest : room.host;

/** O amigo no formato que a tela de partida usa para o rival (rosto, nome e falas do resultado). */
export function rivalProfile(seat: OnlineSeat | undefined): OpponentProfile {
  return {
    id: avatarOf(seat?.avatar).id,
    name: seat?.name?.trim() || T.friendName,
    species: "jogador",
    level: "medio",
    style: "cuidadoso",
    tagline: T.rivalTagline,
    win: T.rivalWin,
    lose: T.rivalLose,
  };
}

/** Texto do convite que vai pelo WhatsApp e afins. */
/** Link do convite: abre a sala no jogo ou, sem o jogo, a página que leva à Play Store. */
export const inviteLink = (code: string) =>
  `https://wordquest.com.br/c/${code}`;
export const inviteText = (code: string) =>
  // Portal (CrazyGames, GameDistribution): sem link para fora (o amigo entra pelo código).
  isPortal() ? T.inviteCodeText(code) : T.inviteText(code, inviteLink(code));
/** Moedas de convite que este amigo rende ao anfitrião: só amigo novo, até o limite. */
export const inviteReward = (
  invited: string[] | undefined,
  friend: string | undefined,
) =>
  friend &&
  !(invited ?? []).includes(friend) &&
  (invited ?? []).length < economy.inviteMax
    ? economy.invite
    : 0;
