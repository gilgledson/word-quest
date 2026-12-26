import type { PremiumState } from "../game/premium";
import type { MasteryState } from "../game/mastery";
import type { RivalBook } from "../game/rivals";
import type { TowerState } from "../game/tower";
import type { BookState } from "../game/book";
import Dexie, { type Table } from "dexie";
import { isGamePix, isPlaygama } from "./platform";
import { playgamaStore } from "./playgamaStore";
import { gamepixStore } from "./gamepixStore";
import type { BotLevel, Session } from "../game/crossword-engine";
import { defaultName } from "../game/avatars";
import type { BotRoom } from "../game/matchmaking";
import type { RewardedState } from "../game/rewarded";
import type { BuilderStats, LocalBuilderGame } from "../game/builder/progress";
import type { AdBreakState } from "../game/adBreak";
import type { StreakState } from "../game/streak";
import type { DailyRankRecord } from "../game/dailyRank";
export interface Player {
  name: string;
  /** Id de `PLAYER_AVATARS`. */
  avatar: string;
  coins: number;
  stars: Record<string, number>;
  sessions: Record<string, Session>;
  daily: string[];
  /** Resultado da primeira conclusão de cada duelo (chave da sessão versus). */
  duels: Record<string, "win" | "draw" | "loss">;
  /** Dificuldade do oponente nas partidas da aventura e do diário. */
  botLevel: BotLevel;
  /** Oponente escolhido (id de `OPPONENTS`); o nível acima acompanha a escolha. */
  opponent: string;
  sound: boolean;
  /** O jogador já mexeu na opção de sons; antes disso o padrão (ligado) vale. */
  soundChosen: boolean;
  /** Música de fundo (padrão: ligada). */
  music: boolean;
  /** Vibração ao jogar (padrão: ligada). */
  vibration: boolean;
  animations: boolean;
  /** Grade em alto contraste: pistas escuras com texto branco, linhas e letras mais fortes. */
  highContrast: boolean;
  /**
   * Assistência automática: sugestões de jogada quando o jogador fica parado (padrão: ligada;
   * `undefined` = ligada). Preferência local, não vai para a nuvem.
   */
  assistAuto?: boolean;
  /** Mão e destaques animados da assistência (padrão: ligados). */
  assistMotion?: boolean;
  /**
   * Índice de Domínio do Jogador (game/mastery): amostras recentes e modo de assistência
   * recomendado. Local (não vai para a nuvem), versionado.
   */
  mastery?: MasteryState;
  /**
   * Como o jogador estava quando a assistência automática chegou (uma vez, na carga): quem já tinha
   * vitórias começa com ajuda mais leve (ver `normalizeAssistStart`). Local.
   */
  assistStart?: { wins: number; veteran: boolean; at: number };
  /** O aviso "Sugestões automáticas ligadas" já apareceu (só para veteranos). Local. */
  assistNoticeSeen?: boolean;
  /** Ajuste da intensidade por desempenho (features/puzzle/assistanceConfig). Local. */
  assist?: { shift: number; quiet: number; struggle: number };
  /** Relógio de 25 s no turno do jogador (padrão: desligado). */
  turnTimer: boolean;
  /** O tutorial da fase 1 já foi concluído ou pulado. */
  tutorialDone: boolean;
  /** As dicas da fase 1 foram dispensadas ("Dispensar") ou todas já vistas. */
  tourDone: boolean;
  /** Dicas da fase 1 já vistas, por id (cada uma aparece quando a mecânica surge). */
  tipsSeen: string[];
  /** A apresentação do curinga (primeira vez que ele chega ao banco) já foi vista. */
  jokerTourDone: boolean;
  /** Baús da tela inicial já abertos (um a cada 5 vitórias). */
  chestsOpened: number;
  /** Palavras descobertas pelo jogador em cada fase (ids); a fase refeita não conta de novo. */
  wordsFound: Record<string, string[]>;
  /**
   * Grande Livro das Palavras (game/book.ts): palavras únicas por idioma da Aventura, do Diário e
   * da Torre, com marcos alcançados e resgatados. Independente de `wordsFound`.
   */
  book?: BookState;
  /** Quando o jogo pediu avaliação na loja (ISO), do mais antigo ao mais novo. */
  reviewAsks?: string[];
  /** Quando a tela inicial pediu sugestões (ISO), do mais antigo ao mais novo (ver services/feedback). */
  feedbackAsks?: string[];
  /** Quando o jogador mandou a última sugestão (ISO). */
  feedbackSent?: string;
  /** Avatares premium comprados (ids de `PREMIUM_AVATARS`, game/avatars). */
  avatars?: string[];
  /** Molduras de perfil compradas (ids de `FRAME_IDS`, game/frames). */
  frames?: string[];
  /** Presentes do próprio jogo já abertos (ids, como `SEASON_GIFT.id` em game/gifts). */
  seasonGifts?: string[];
  /** Moldura em uso em volta do avatar (uma das compradas); ausente = sem moldura. */
  frame?: string;
  /** Tabuleiros comprados (ids de `BOARD_IDS`, game/boards). */
  boards?: string[];
  /** Tabuleiro em uso na partida (um dos comprados); ausente = o tabuleiro de sempre. */
  board?: string;
  /** Itens da loja no inventário (usos restantes de cada um). */
  items?: Partial<Record<"curinga" | "vogal" | "maonova", number>>;
  /** Pedidos de pacotes de moedas já entregues (ids de pedido da Play, os mais novos no fim). */
  iapOrders?: string[];
  /** A oferta de início (pacote de moedas que só sai uma vez) já foi comprada. */
  starterBought?: boolean;
  /**
   * Dicas de boas-vindas já usadas (0 a 5, só sobe; ver game/starterHints). Ausente até a migração
   * (`normalizeStarterHints`) decidir entre jogador novo e quem já progrediu.
   */
  starterHintsUsed?: number;
  /** Dicas ganhas no vídeo do aviso de moedas (game/rewarded `VIDEO_HINTS`), gastas antes das moedas. */
  videoHints?: number;
  /** "Sem anúncios" e a assinatura Plus (game/premium), conferidos com a Play. */
  premium?: PremiumState;
  /** Dia (AAAA-MM-DD) em que o Plus foi oferecido depois de um vídeo de tela cheia (1 vez por dia). */
  plusNudge?: string;
  /** Última versão antiga da loja (anterior à 7.3) em que o jogador foi visto (game/updateReward). */
  oldNative?: string;
  /** Já ganhou as moedas por atualizar o app da loja. */
  updateRewarded?: boolean;
  /** Quantas vezes o app foi aberto (contado a partir da versão com o Plus). */
  appOpens?: number;
  /** O convite do Plus da 2ª abertura do jogo já apareceu (uma vez só). */
  plusOpenShown?: boolean;
  /** Primeiro dia de jogo neste aparelho (AAAA-MM-DD): a oferta de início aparece a partir do dia seguinte. */
  firstDay?: string;
  /** Dia em que o banner da oferta de início foi dispensado (some só nesse dia). */
  offerHidden?: string;
  /**
   * Fim do prazo da oferta de início (ms desde 1970): marcado na primeira vez que ela aparece; depois
   * disso ela some (game/starterOffer).
   */
  offerUntil?: number;
  /** Apostas reservadas em duelos ao vivo ainda não acertados (código da sala → moedas). */
  wagers?: Record<string, number>;
  /**
   * Código do duelo ao vivo em andamento. Hoje só as partidas da procura contra o rival do jogo
   * (`botRooms`); as do servidor ficam em `onlineMatches` (marcas antigas migram para lá).
   */
  activeOnline?: string;
  /** Duelos por turnos que o jogador acompanha ("Minhas partidas"), do mais recente ao mais antigo. */
  onlineMatches?: string[];
  /**
   * Partidas da procura de oponente em que ninguém chegou e o rival do jogo assumiu (código →
   * partida). Ficam só no aparelho: a tela da sala as abre como um duelo ao vivo.
   */
  botRooms?: Record<string, BotRoom>;
  /**
   * Amigos (uid) que o jogador já viu na lista: os outros aparecem nas notificações como "aceitou
   * seu pedido de amizade" até o painel ser fechado.
   */
  friendsSeen?: string[];
  /** Jogadores bloqueados (uid → nome e quando), cópia de `blocks/{eu}` (features/playerSafety). */
  blocked?: Record<string, { name: string; at: number }>;
  /** Já procurou oponente no duelo online alguma vez (some o convite do fim da fase). */
  onlineSearched?: boolean;
  /** Amigos (uid do duelo ao vivo) que já renderam moedas de convite. */
  invitedFriends?: string[];
  /** Pessoas com quem duelou (game/rivals): a lista "Rivais recentes" da tela inicial. */
  rivals?: RivalBook;
  /** Grade em uso em cada fase (índice da variante); ausente = a original. Muda a cada revanche. */
  variants?: Record<string, number>;
  /** Últimas partidas concluídas (a mais recente primeiro). */
  history: GameRecord[];
  /** Conquistas já resgatadas (ids de `ACHIEVEMENTS`). */
  achievements: string[];
  /** Vitórias sem nenhuma letra errada (alimenta a conquista "Mão certeira"). */
  cleanWins: number;
  /** Vitórias de duelo pagas no dia do jogo (`date`), para o limite de vitórias cheias (ver `economy.fullWinsPerDay`). */
  paidWins?: { date: string; count: number };
  /** Torre das Palavras (game/tower): maior andar vencido, tentativas no atual e a semente da ordem. */
  tower?: TowerState;
  /** Tentativas em cada fase da Aventura (id da fase → quantas vezes começou), para a medição. */
  levelAttempts?: Record<string, number>;
  /** Marcos do funil já medidos (primeira jogada, primeira palavra…; ver game/funnel). */
  milestones?: string[];
  /** Dia do jogo (AAAA-MM-DD) do primeiro duelo terminado (perfil do jogador e base antiga do `second_day_duel`). */
  firstDuelDay?: string;
  /** Dia do jogo (AAAA-MM-DD) em que o app foi aberto pela primeira vez (instalação): base do `d1_open`. */
  firstOpenDay?: string;
  /** Dia do jogo (AAAA-MM-DD) da primeira jogada: base do marco `second_day_duel` (voltou em outro dia). */
  firstPlayDay?: string;
  /** O jogador confirmou nome e avatar (pedidos antes do primeiro duelo ao vivo). */
  profileSet?: boolean;
  /** Sequência de dias com partida terminada, protetores e marcos (ver game/streak). */
  streak?: StreakState;
  /** Recompensa por voltar: último dia pego e o dia do ciclo de 7 (ver game/loginReward). */
  loginReward?: { last: string; day: number };
  /** Vídeos premiados que pagaram hoje e partidas já dobradas (ver game/rewarded). */
  rewarded?: RewardedState;
  /** Teste do vídeo de tela cheia após o 3º duelo do dia: grupo e contagem (ver game/adBreak). */
  adBreak?: AdBreakState;
  /** Lembretes diários por notificação (padrão: ligados; o Android ainda pede permissão). */
  reminders?: boolean;
  /**
   * Última conta do Play Games que entrou neste aparelho (nome e foto). Fica só aqui, como cache:
   * o Perfil mostra a conta na hora, sem esperar o login automático nem depender de internet.
   */
  playGames?: PlayAccount;
  /**
   * Conta do Firebase em que este aparelho está, quando ela tem uma conta Google ligada (Perfil →
   * Conta). Guardada no aparelho para mostrar o estado e decidir a sincronização sem baixar o
   * Firebase na abertura. Só o uid e o e-mail/nome da conta Google, nunca tokens.
   */
  account?: AccountLink;
  /** A web já mostrou o cartão de boas-vindas da conta (não volta a aparecer sozinho). */
  accountWelcomeSeen?: boolean;
  /**
   * XP da liga semanal feito no aparelho (ver game/league). Fica só aqui: a liga é do uid do duelo
   * ao vivo, não vai para a nuvem do Play Games.
   */
  league?: {
    week: string;
    xp: number;
    sent: number;
    /** Liga e grupo desta semana, depois de entrar (ver services/league). */
    seat?: {
      tier: "bronze" | "prata" | "ouro" | "cristal" | "diamante";
      group: string;
    };
  };
  /** Liga atual, como o servidor disse da última vez (para mostrar sem internet). */
  leagueTier?: "bronze" | "prata" | "ouro" | "cristal" | "diamante";
  /** Última semana cujo resultado da liga já foi mostrado e pago. */
  leagueSeen?: string;
  /**
   * Ranking do desafio diário, por data (as mais recentes): se a primeira partida do dia valeu,
   * os pontos enviados, a posição e se o prêmio do fechamento já foi pago (ver game/dailyRank).
   */
  dailyRank?: Record<string, DailyRankRecord>;
  /** Até quando (ms) vale o dobro de XP da liga comprado na liga (ver game/league). */
  xpBoostUntil?: number;
  // --- Construtor de Palavras (todos opcionais: saves antigos continuam valendo sem migração) ---
  /** Trilha escolhida no card da Aventura da home. */
  adventureMode?: "crossword" | "builder";
  /** Estrelas da trilha do Construtor (ids "c:<mundo>:<n>"), separadas das de palavras cruzadas. */
  builderStars?: Record<string, number>;
  builderChestsOpened?: number;
  builderStats?: BuilderStats;
  /** Partidas offline do Construtor em andamento (e as últimas terminadas). */
  builderGames?: Record<string, LocalBuilderGame>;
  builderTutorialDone?: boolean;
  /** Duelos online do Construtor cujo prêmio já foi creditado (uma vez só). */
  builderCredited?: Record<string, true>;
  /** Resgates de prêmio em andamento: sala → claimId (refeitos se o app fechar no meio). */
  builderPendingClaims?: Record<string, string>;
}
export interface AccountLink {
  uid: string;
  google?: { email?: string; name?: string };
  /** Só no iPhone; pode existir junto com o Google. */
  apple?: { email?: string };
  /** Quando a conta foi ligada/entrou neste aparelho. */
  at: number;
}
/** Conta com Google ou Apple: a que volta noutro aparelho e guarda o progresso na nuvem. */
export const cloudAccount = (a?: AccountLink): a is AccountLink =>
  !!(a?.google || a?.apple);
export interface PlayAccount {
  name: string;
  /** Foto do perfil como imagem embutida (data URL), quando a conta tem uma. */
  photo?: string;
}
export interface GameRecord {
  puzzleId: string;
  /** Id do oponente (`OPPONENTS`), quando a partida o registrou. */
  opponent?: string;
  result: "win" | "draw" | "loss";
  p: number;
  ai: number;
  date: string;
}
export const HISTORY_MAX = 10;
export const initialPlayer: Player = {
  /** Nome padrão no idioma do jogo (lido ao criar o jogador). */
  get name() {
    return defaultName();
  },
  avatar: "jogador",
  coins: 100,
  stars: {},
  sessions: {},
  daily: [],
  duels: {},
  botLevel: "medio",
  opponent: "sabi",
  sound: true,
  soundChosen: false,
  music: true,
  vibration: true,
  animations: true,
  highContrast: false,
  turnTimer: false,
  tutorialDone: false,
  tourDone: false,
  tipsSeen: [],
  jokerTourDone: false,
  chestsOpened: 0,
  wordsFound: {},
  history: [],
  achievements: [],
  cleanWins: 0,
};
export interface PlayerRepository {
  load(): Promise<Player | undefined>;
  save(player: Player): Promise<void>;
}
/** Conteúdo baixado (fases, rivais, mundos), guardado inteiro para valer nas próximas aberturas. */
export interface StoredContent {
  /** "content" (português) ou "content-<idioma>". */
  id: string;
  data: unknown;
}
/** Imagem baixada do servidor de conteúdo; a chave é o endereço (cada versão tem o seu). */
export interface StoredAsset {
  url: string;
  blob: Blob;
  savedAt: number;
}
/** Dicionário do Construtor de Palavras (DAWG), guardado por versão (cada uma é imutável). */
export interface StoredDictionary {
  version: string;
  lang: string;
  sha256: string;
  data: ArrayBuffer;
  savedAt: number;
}
/** Cópia completa do jogador guardada no aparelho (services/backups). */
export interface StoredBackup {
  id?: number;
  /** Conta de onde a cópia saiu ("" = visitante sem conta conhecida). */
  uid: string;
  at: number;
  reason: string;
  data: Player;
}
class Database extends Dexie {
  players!: Table<{ id: string; data: Player }, string>;
  content!: Table<StoredContent, string>;
  assets!: Table<StoredAsset, string>;
  dictionaries!: Table<StoredDictionary, string>;
  backups!: Table<StoredBackup, number>;
  constructor() {
    super("wordquest");
    this.version(1).stores({ players: "id" });
    this.version(2).stores({ players: "id", content: "id", assets: "url" });
    // Só acrescenta a tabela dos dicionários: nada do que já está guardado muda.
    this.version(3).stores({
      players: "id",
      content: "id",
      assets: "url",
      dictionaries: "version, lang",
    });
    // Cópias de segurança do jogador antes de trocar de conta ou sair (services/backups).
    this.version(4).stores({
      players: "id",
      content: "id",
      assets: "url",
      dictionaries: "version, lang",
      backups: "++id, uid, at",
    });
  }
}
const db = new Database();
/** Cache do conteúdo baixado e das imagens dele (src/content). */
/** Chave do conteúdo guardado de cada idioma (o português fica na de sempre). */
const contentKey = (lang: string) =>
  lang === "pt" ? "content" : `content-${lang}`;
export const contentStore = {
  async load(lang = "pt") {
    return (await db.content.get(contentKey(lang)))?.data;
  },
  async save(data: unknown, lang = "pt") {
    await db.content.put({ id: contentKey(lang), data });
  },
  async asset(url: string) {
    return (await db.assets.get(url))?.blob;
  },
  async saveAsset(url: string, blob: Blob) {
    await db.assets.put({ url, blob, savedAt: Date.now() });
  },
  /** Apaga as imagens que o conteúdo em uso não cita mais. */
  async pruneAssets(keep: Set<string>) {
    const urls = (await db.assets.toCollection().primaryKeys()) as string[];
    await db.assets.bulkDelete(urls.filter((u) => !keep.has(u)));
  },
};
/** Dicionários do Construtor guardados no aparelho (services/builderDictionary). */
export const dictionaryStore = {
  get: (version: string) => db.dictionaries.get(version),
  put: (d: StoredDictionary) => db.dictionaries.put(d),
  async newest(lang: string) {
    const all = await db.dictionaries.where("lang").equals(lang).toArray();
    return all.sort((a, b) => b.savedAt - a.savedAt)[0];
  },
  /** Apaga as versões antigas de um idioma, menos as que `keep` lista (partidas em andamento). */
  async prune(lang: string, keep: Set<string>) {
    const all = await db.dictionaries.where("lang").equals(lang).toArray();
    await db.dictionaries.bulkDelete(
      all.filter((d) => !keep.has(d.version)).map((d) => d.version),
    );
  },
};
export const repository: PlayerRepository = {
  async load() {
    // Playgama: o progresso fica no armazenamento da plataforma (regra deles: nada de IndexedDB).
    if (isPlaygama()) return playgamaStore.load();
    // GamePix: no localStorage, que o SDK deles sincroniza com a conta do jogador (IndexedDB não).
    if (isGamePix()) return gamepixStore.load();
    return (await db.players.get("local"))?.data;
  },
  async save(data) {
    if (isPlaygama()) return playgamaStore.save(data);
    if (isGamePix()) return gamepixStore.save(data);
    await db.players.put({ id: "local", data });
  },
};
/** Cópias de segurança guardadas no aparelho (as mais recentes primeiro). */
export const backupStore = {
  add: (b: StoredBackup) => db.backups.add(b),
  async list() {
    return (await db.backups
      .orderBy("at")
      .reverse()
      .toArray()) as StoredBackup[];
  },
  async latestFor(uid: string) {
    const all = await db.backups.where("uid").equals(uid).toArray();
    return all.sort((a, b) => b.at - a.at)[0];
  },
  delete: (ids: number[]) => db.backups.bulkDelete(ids),
};
/**
 * Conta excluída: apaga deste aparelho o jogador e as cópias dele ("" são as de visitante, sem conta
 * conhecida). As cópias de outras contas ficam: as moedas delas só existem aqui.
 */
export async function wipePlayer(uid: string | undefined) {
  await db.players.clear();
  await db.backups
    .where("uid")
    .anyOf(["", ...(uid ? [uid] : [])])
    .delete();
}
