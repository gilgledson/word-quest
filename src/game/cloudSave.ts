import { isFrameId } from "./frames";
import { isBoardId } from "./boards";
import { isPremiumAvatar } from "./avatars";
import {
  initialPlayer,
  type PlayAccount,
  type Player,
} from "../services/repository";
import { mergeRewarded } from "./rewarded";
import { mergeStats, type BuilderStats } from "./builder/progress";
import { mergeTower } from "./tower";
import {
  BOOK_LANGS,
  mergeBook,
  parseBook,
  refreshEarned,
  type BookState,
} from "./book";
import { bookCatalog } from "./bookCatalog";
import { mergeStreak, type StreakState } from "./streak";
import { normalizeStarterHints, STARTER_HINTS } from "./starterHints";

/**
 * Progresso guardado na conta do jogador (Jogos salvos do Google Play Games). Vai só o que é
 * progresso: partidas em andamento, histórico e ajustes do aparelho (som, vibração, contraste)
 * ficam de fora.
 */
export interface CloudSave {
  v: 1;
  name: string;
  avatar: string;
  coins: number;
  stars: Record<string, number>;
  daily: string[];
  duels: Player["duels"];
  wordsFound: Record<string, string[]>;
  achievements: string[];
  cleanWins: number;
  chestsOpened: number;
  tutorialDone: boolean;
  tourDone: boolean;
  tipsSeen: string[];
  jokerTourDone: boolean;
  /** Vídeos premiados do dia (trocar de aparelho não devolve vídeos ao limite). */
  rewarded?: { date: string; count: number };
  /** Avatares premium comprados (comprar num aparelho vale no outro). */
  avatars?: string[];
  /** Molduras de perfil compradas e a em uso (comprar num aparelho vale no outro). */
  frames?: string[];
  frame?: string;
  /** Tabuleiros comprados e o em uso (comprar num aparelho vale no outro). */
  boards?: string[];
  board?: string;
  /** Trilha do Construtor de Palavras (estrelas, baús e estatísticas). */
  builderStars?: Record<string, number>;
  builderChestsOpened?: number;
  builderStats?: BuilderStats;
  /** Pacotes de moedas: pedidos já entregues e a oferta de início (comprada uma vez por jogador). */
  iapOrders?: string[];
  starterBought?: boolean;
  /** Fim do prazo da oferta de início (não recomeça ao trocar de aparelho). */
  offerUntil?: number;
  /** Torre das Palavras: o maior andar vencido. */
  towerBest?: number;
  /** Grande Livro das Palavras (game/book.ts). */
  book?: BookState;
  /** Sequência de dias (trocar de aparelho não zera a sequência). */
  streak?: StreakState;
  /** Dicas de boas-vindas já usadas (só sobe: trocar de aparelho não devolve dicas). */
  starterHintsUsed?: number;
  /** Dicas ganhas em vídeo ainda guardadas (junta pelo maior, como as moedas). */
  videoHints?: number;
  /** Novos amigos já vistos no sino (trocar de aparelho não os mostra como novos de novo). */
  friendsSeen?: string[];
}

export function toCloud(p: Player): CloudSave {
  return {
    v: 1,
    name: p.name,
    avatar: p.avatar,
    coins: p.coins,
    stars: p.stars,
    daily: p.daily,
    duels: p.duels,
    wordsFound: p.wordsFound,
    achievements: p.achievements ?? [],
    cleanWins: p.cleanWins ?? 0,
    chestsOpened: p.chestsOpened,
    tutorialDone: p.tutorialDone,
    tourDone: p.tourDone,
    tipsSeen: p.tipsSeen,
    jokerTourDone: p.jokerTourDone,
    ...(typeof p.starterHintsUsed === "number"
      ? { starterHintsUsed: p.starterHintsUsed }
      : {}),
    ...(p.videoHints ? { videoHints: p.videoHints } : {}),
    ...(p.rewarded
      ? { rewarded: { date: p.rewarded.date, count: p.rewarded.count } }
      : {}),
    ...(p.avatars?.length ? { avatars: p.avatars } : {}),
    ...(p.frames?.length ? { frames: p.frames } : {}),
    ...(p.frame ? { frame: p.frame } : {}),
    ...(p.boards?.length ? { boards: p.boards } : {}),
    ...(p.board ? { board: p.board } : {}),
    ...(p.builderStars && Object.keys(p.builderStars).length
      ? { builderStars: p.builderStars }
      : {}),
    ...(p.builderChestsOpened
      ? { builderChestsOpened: p.builderChestsOpened }
      : {}),
    ...(p.builderStats ? { builderStats: p.builderStats } : {}),
    ...(p.iapOrders?.length ? { iapOrders: p.iapOrders } : {}),
    ...(p.starterBought ? { starterBought: true } : {}),
    ...(p.offerUntil ? { offerUntil: p.offerUntil } : {}),
    ...(p.tower?.best ? { towerBest: p.tower.best } : {}),
    ...(p.streak ? { streak: p.streak } : {}),
    ...(p.book ? { book: p.book } : {}),
    ...(p.friendsSeen?.length
      ? { friendsSeen: p.friendsSeen.slice(-FRIENDS_SEEN_MAX) }
      : {}),
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const count = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;

/** Lê o texto salvo na nuvem. Qualquer coisa fora do formato é descartada, campo a campo. */
export function parseCloud(text: string | null | undefined) {
  if (!text) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(raw) || raw.v !== 1) return undefined;
  const stars: Record<string, number> = {};
  if (isRecord(raw.stars))
    for (const [id, n] of Object.entries(raw.stars))
      if (count(n) > 0) stars[id] = Math.min(3, count(n));
  const duels: Player["duels"] = {};
  if (isRecord(raw.duels))
    for (const [id, r] of Object.entries(raw.duels))
      if (r === "win" || r === "draw" || r === "loss") duels[id] = r;
  const wordsFound: Record<string, string[]> = {};
  if (isRecord(raw.wordsFound))
    for (const [id, list] of Object.entries(raw.wordsFound))
      wordsFound[id] = strings(list);
  const save: CloudSave = {
    v: 1,
    name: typeof raw.name === "string" ? raw.name.slice(0, 30) : "",
    avatar: typeof raw.avatar === "string" ? raw.avatar : "",
    coins: count(raw.coins),
    stars,
    daily: strings(raw.daily),
    duels,
    wordsFound,
    achievements: strings(raw.achievements),
    cleanWins: count(raw.cleanWins),
    chestsOpened: count(raw.chestsOpened),
    tutorialDone: raw.tutorialDone === true,
    tourDone: raw.tourDone === true,
    tipsSeen: strings(raw.tipsSeen),
    jokerTourDone: raw.jokerTourDone === true,
  };
  const orders = strings(raw.iapOrders).slice(-50);
  if (orders.length) save.iapOrders = orders;
  if (raw.starterBought === true) save.starterBought = true;
  if (typeof raw.offerUntil === "number" && raw.offerUntil > 0)
    save.offerUntil = raw.offerUntil;
  if (count(raw.towerBest) > 0) save.towerBest = count(raw.towerBest);
  const friendsSeen = strings(raw.friendsSeen).slice(-FRIENDS_SEEN_MAX);
  if (friendsSeen.length) save.friendsSeen = friendsSeen;
  const book = parseBook(raw.book);
  if (book) save.book = book;
  if (
    isRecord(raw.streak) &&
    typeof raw.streak.last === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(raw.streak.last) &&
    count(raw.streak.count) > 0
  )
    save.streak = {
      last: raw.streak.last,
      count: count(raw.streak.count),
      best: Math.max(count(raw.streak.best), count(raw.streak.count)),
      ...(count(raw.streak.freezes) > 0
        ? { freezes: count(raw.streak.freezes) }
        : {}),
      ...(raw.streak.seen !== undefined
        ? { seen: count(raw.streak.seen) }
        : {}),
    };
  if (typeof raw.starterHintsUsed === "number")
    save.starterHintsUsed = Math.min(
      STARTER_HINTS,
      count(raw.starterHintsUsed),
    );
  if (count(raw.videoHints) > 0)
    save.videoHints = Math.min(100, count(raw.videoHints));
  const avatars = strings(raw.avatars).filter(isPremiumAvatar);
  if (avatars.length) save.avatars = avatars;
  const frames = strings(raw.frames).filter(isFrameId);
  if (frames.length) save.frames = frames;
  if (isFrameId(raw.frame)) save.frame = raw.frame;
  const boards = strings(raw.boards).filter(isBoardId);
  if (boards.length) save.boards = boards;
  if (isBoardId(raw.board)) save.board = raw.board;
  if (isRecord(raw.builderStars)) {
    const bs: Record<string, number> = {};
    for (const [id, n] of Object.entries(raw.builderStars))
      if (id.startsWith("c:") && count(n) > 0) bs[id] = Math.min(3, count(n));
    if (Object.keys(bs).length) save.builderStars = bs;
  }
  if (count(raw.builderChestsOpened))
    save.builderChestsOpened = count(raw.builderChestsOpened);
  if (isRecord(raw.builderStats)) {
    const st = raw.builderStats;
    save.builderStats = {
      played: count(st.played),
      wins: count(st.wins),
      losses: count(st.losses),
      draws: count(st.draws),
      words: count(st.words),
      longestWord:
        typeof st.longestWord === "string" ? st.longestWord.slice(0, 15) : "",
      bestMove: count(st.bestMove),
      bestScore: count(st.bestScore),
    };
  }
  if (
    isRecord(raw.rewarded) &&
    typeof raw.rewarded.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(raw.rewarded.date)
  )
    save.rewarded = {
      date: raw.rewarded.date,
      count: count(raw.rewarded.count),
    };
  return save;
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
/** Quantos amigos vistos guardar (os mais recentes), igual ao limite local do sino. */
const FRIENDS_SEEN_MAX = 500;
const RANK = { loss: 0, draw: 1, win: 2 } as const;

/** Tamanho máximo do nome do jogador. */
const NAME_MAX = 30;
/** O jogador ainda não escolheu um nome: usa o de fábrica ou o que veio do Play Games. */
export const followsAccount = (p: Player) =>
  !p.name.trim() ||
  p.name === initialPlayer.name ||
  p.name === p.playGames?.name.slice(0, NAME_MAX);
/**
 * Registra a conta do Play Games que entrou: guarda nome e foto no aparelho e, se o jogador ainda
 * não escolheu um nome, passa a usar o da conta (e acompanha se ele mudar lá). Um nome digitado
 * pelo jogador nunca é trocado.
 */
export function adoptAccount(p: Player, account: PlayAccount): Player {
  const name = followsAccount(p) ? account.name.slice(0, NAME_MAX) : p.name;
  const old = p.playGames;
  if (
    name === p.name &&
    old?.name === account.name &&
    old?.photo === account.photo
  )
    return p;
  return { ...p, name, playGames: account };
}

/**
 * Junta o progresso do aparelho com o da nuvem sem perder nada de nenhum dos dois: fica o maior de
 * cada número (estrelas por fase, moedas, baús) e a união de cada lista (palavras, dias do diário,
 * conquistas resgatadas). Nome e avatar só vêm da nuvem se os do aparelho ainda forem os de fábrica.
 */
export function mergeCloud(local: Player, cloud: CloudSave): Player {
  const stars = { ...local.stars };
  for (const [id, n] of Object.entries(cloud.stars))
    stars[id] = Math.max(stars[id] ?? 0, n);
  const duels = { ...local.duels };
  for (const [id, r] of Object.entries(cloud.duels))
    if (!duels[id] || RANK[r] > RANK[duels[id]]) duels[id] = r;
  const wordsFound = { ...local.wordsFound };
  for (const [id, list] of Object.entries(cloud.wordsFound))
    wordsFound[id] = union(wordsFound[id] ?? [], list);
  // O nome escolhido pelo jogador na conta vale mais que o de fábrica e que o do Play Games.
  const chosen = cloud.name && cloud.name !== initialPlayer.name;
  const untouched =
    followsAccount(local) && local.avatar === initialPlayer.avatar;
  // Dicas de boas-vindas: o maior número de usadas. Um save antigo, de antes do campo, com fases
  // vencidas conta como 5 usadas (veterano), para um aparelho novo não devolver as dicas.
  const cloudStarter =
    cloud.starterHintsUsed ??
    (Object.values(cloud.stars).some((n) => n > 0) ? STARTER_HINTS : undefined);
  const starterHintsUsed =
    local.starterHintsUsed === undefined && cloudStarter === undefined
      ? undefined
      : Math.max(local.starterHintsUsed ?? 0, cloudStarter ?? 0);
  return normalizeStarterHints({
    ...local,
    ...(starterHintsUsed !== undefined ? { starterHintsUsed } : {}),
    ...(local.videoHints || cloud.videoHints
      ? { videoHints: Math.max(local.videoHints ?? 0, cloud.videoHints ?? 0) }
      : {}),
    name: followsAccount(local) && chosen ? cloud.name : local.name,
    avatar: untouched && cloud.avatar ? cloud.avatar : local.avatar,
    coins: Math.max(local.coins, cloud.coins),
    stars,
    daily: union(local.daily, cloud.daily).sort(),
    duels,
    wordsFound,
    achievements: union(local.achievements ?? [], cloud.achievements),
    cleanWins: Math.max(local.cleanWins ?? 0, cloud.cleanWins),
    chestsOpened: Math.max(local.chestsOpened, cloud.chestsOpened),
    tutorialDone: local.tutorialDone || cloud.tutorialDone,
    tourDone: local.tourDone || cloud.tourDone,
    tipsSeen: union(local.tipsSeen, cloud.tipsSeen),
    jokerTourDone: local.jokerTourDone || cloud.jokerTourDone,
    rewarded: mergeRewarded(local.rewarded, cloud.rewarded),
    ...(local.avatars?.length || cloud.avatars?.length
      ? { avatars: union(local.avatars ?? [], cloud.avatars ?? []) }
      : {}),
    // Molduras: a união das compradas; a em uso é a do aparelho (ou a da nuvem, se não há nenhuma).
    ...(local.frames?.length || cloud.frames?.length
      ? { frames: union(local.frames ?? [], cloud.frames ?? []) }
      : {}),
    ...(local.frame || cloud.frame
      ? { frame: local.frame ?? cloud.frame }
      : {}),
    // Tabuleiros: a união dos comprados; o em uso é o do aparelho (ou o da nuvem, se não há nenhum).
    ...(local.boards?.length || cloud.boards?.length
      ? { boards: union(local.boards ?? [], cloud.boards ?? []) }
      : {}),
    ...(local.board || cloud.board
      ? { board: local.board ?? cloud.board }
      : {}),
    // Construtor de Palavras: estrelas por fase (o maior), baús e estatísticas (o maior de cada).
    ...(local.builderStars || cloud.builderStars
      ? { builderStars: maxStars(local.builderStars, cloud.builderStars) }
      : {}),
    ...(local.builderChestsOpened || cloud.builderChestsOpened
      ? {
          builderChestsOpened: Math.max(
            local.builderChestsOpened ?? 0,
            cloud.builderChestsOpened ?? 0,
          ),
        }
      : {}),
    ...(local.builderStats || cloud.builderStats
      ? { builderStats: mergeStats(local.builderStats, cloud.builderStats) }
      : {}),
    // Pacotes de moedas: as moedas já vêm no maior saldo; aqui ficam os pedidos e a oferta de início.
    ...(local.iapOrders?.length || cloud.iapOrders?.length
      ? {
          iapOrders: union(local.iapOrders ?? [], cloud.iapOrders ?? []).slice(
            -50,
          ),
        }
      : {}),
    ...(local.starterBought || cloud.starterBought
      ? { starterBought: true }
      : {}),
    // Prazo da oferta: vale o que termina primeiro (visto antes em um dos aparelhos).
    ...(local.offerUntil || cloud.offerUntil
      ? {
          offerUntil: Math.min(
            local.offerUntil ?? Infinity,
            cloud.offerUntil ?? Infinity,
          ),
        }
      : {}),
    // Amigos vistos no sino: a união dos dois aparelhos (os mais recentes, até o limite).
    ...(local.friendsSeen?.length || cloud.friendsSeen?.length
      ? {
          friendsSeen: union(
            local.friendsSeen ?? [],
            cloud.friendsSeen ?? [],
          ).slice(-FRIENDS_SEEN_MAX),
        }
      : {}),
    // Torre: vale o maior andar (a semente da ordem das grades é a do aparelho).
    ...(local.tower || cloud.towerBest
      ? { tower: mergeTower(local.tower, cloud.towerBest) }
      : {}),
    // Sequência: vale a mais recente (e, no mesmo dia, a maior); o recorde é o maior dos dois.
    ...(local.streak || cloud.streak
      ? { streak: mergeStreak(local.streak, cloud.streak) }
      : {}),
    // Grande Livro: união por idioma e palavra (fica a primeira descoberta conhecida); depois,
    // os marcos que só a soma dos dois aparelhos alcança passam a "a resgatar".
    ...(local.book || cloud.book
      ? { book: refreshAllEarned(mergeBook(local.book, cloud.book)) }
      : {}),
  });
}

/** Marcos alcançados em todos os idiomas com catálogo carregado. */
function refreshAllEarned(book: BookState | undefined) {
  let b = book;
  for (const l of BOOK_LANGS) b = refreshEarned(b, bookCatalog(l));
  return b;
}

const maxStars = (
  a: Record<string, number> = {},
  b: Record<string, number> = {},
) => {
  const out = { ...a };
  for (const [id, n] of Object.entries(b)) out[id] = Math.max(out[id] ?? 0, n);
  return out;
};

/** Texto que vai para a nuvem (e que serve para saber se algo mudou desde o último envio). */
export const cloudText = (p: Player) => JSON.stringify(toCloud(p));
