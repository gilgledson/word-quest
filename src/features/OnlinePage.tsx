import { BT } from "../i18n/builder";
import { builderEnabled } from "../services/featureFlags";
import { roomMode } from "../services/builderOnline";
import { BuilderChallenge, ModeTabs } from "./builder/ModePicker";
import { CLARITY_MASK } from "../services/clarity";
import { canSay, type ChatId, type ChatLine } from "../game/duelChat";
import {
  withRival,
  withRivalResult,
  type RivalBook,
  type RivalResult,
} from "../game/rivals";
import { coinSource } from "../services/coinFlow";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { addLeagueXp, LEAGUE_XP } from "../game/league";
import { FramedAvatar } from "../components/FrameArt";
import type { Player } from "../services/repository";
import { currentFrame, isFrameId } from "../game/frames";
import { isPlus } from "../game/premium";
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Bot,
  Copy,
  Dices,
  Search,
  Share2,
  Sparkles,
  Swords,
  Timer,
  Users,
  X,
  Gamepad2,
  Send,
  Trophy,
} from "lucide-react";
import { themeArt, today } from "../data/catalog";
import { AssetImage } from "../components/AssetImage";
import { PuzzleEngine, economy, type Session } from "../game/crossword-engine";
import {
  CODE_LENGTH,
  onlineThemes,
  SURPRISE_THEME,
  cleanCode,
  inviteText,
  inviteReward,
  isExpired,
  isLive,
  hoursLeft,
  ROOM_DECLINED,
  ROOM_EXPIRED,
  endedWithoutMatch,
  ROOM_TIMEOUT,
  timedOutUid,
  turnUid,
  withMatch,
  withoutMatch,
  wonByForfeitOf,
  BET_OPTIONS,
  BOARD_SIZES,
  DEFAULT_BOARD,
  betPayout,
  sizeOf,
  themeSizes,
  type BoardSize,
  NO_RULES,
  turnLabel,
  newCode,
  roomPuzzle,
  pickOnlinePuzzle,
  roomThemeName,
  rivalProfile,
  rivalSeat,
  roleOf,
  sessionKeyOf,
  startOnline,
  toShared,
  themeOfPuzzle,
  roomLang,
  roomSource,
  toView,
  type OnlineRoom,
  type OnlineSeat,
} from "../game/online";
import {
  onlineAvailable,
  onlineBackend,
  onlineErrorText,
  type OnlineBackend,
} from "../services/online";
import { chanceAllowed } from "../services/ios";
import { usePlayer } from "../stores/player";
import { Duel } from "./PuzzlePage";
import { useMatchItems, type MatchItem } from "./myMatches";
import {
  cancelChallenge,
  SentChallengesList,
  useSentChallenges,
} from "./SentChallenges";
import { RivalsList } from "./Rivals";
import { LeagueHomeCard } from "./League";
import { rivalsText as RT } from "../i18n/rivals";
import { wideT } from "../i18n/wide";
import { useCompactWeb, useSideNavWeb } from "../hooks/useWideWeb";
import { loadProfile } from "../services/profile";
import { enableDuelPush } from "../services/push";
import { DuelPushGate, DuelPushRoute, duelPushBlocked } from "./DuelPushGate";
import { copyText, shareText } from "../services/share";
import { track } from "../services/telemetry";
import { OpponentAvatar } from "../components/OpponentAvatar";
import {
  avatarOf,
  needsProfile,
  NAME_MAX,
  NAME_MIN,
  PLAYER_AVATARS,
  pickableAvatars,
} from "../game/avatars";
import { CoinIcon } from "../components/CoinIcon";
import { MatchToast, MatchToasts } from "../components/MatchToast";
import { RecaptchaNotice } from "../components/RecaptchaNotice";
import { BoardSizePicker } from "./BoardSizePicker";
import { ThemeCarousel } from "./ThemeCarousel";
import { gradeParaJogar, temasDoIdioma, useTemasIA } from "../services/temaIA";
import { TEMA_IA_SIZES, type TemaIASize } from "../game/temaIA";
import { temaIAT } from "../i18n/temaIA";
import { Choices } from "./Choices";
import { onlineText as T } from "../i18n/online";
import { serverLang } from "../i18n";
import { safetyT } from "../i18n/safety";
import { isBlocked } from "./playerSafety";
import {
  MATCH_BOARD,
  MATCH_RULES,
  searchWait,
  SEARCH_POLL_MS,
  fakeSeat,
  oldBotRooms,
  pickEntry,
  staleEntries,
  LOBBY_FRESH_MS,
  LOBBY_WAIT_MS,
  type BotRoom,
  type LobbyEntry,
} from "../game/matchmaking";

/** Depois de quanto tempo sem conexão do amigo o jogador pode encerrar a partida. */
/** Quanto o amigo espera alguém sem conexão antes de poder encerrar (e ficar com a vitória). */
export const RIVAL_OFFLINE_MS = 120_000;
/** Quanto a tela "Oponente encontrado!" fica antes de abrir a partida. */
const FOUND_MS = 1_800;
/** Quanto a procura espera o servidor apagar a própria sala antes de seguir com o rival do jogo. */
const GIVE_UP_MS = 2_500;

/** Assento do jogador na sala: nome, avatar e a moldura em uso (o amigo a vê no duelo). */
const seatOf = (uid: string, p: Player): OnlineSeat => {
  const frame = currentFrame(p);
  return {
    uid,
    name: p.name.trim() || T.defaultPlayer,
    avatar: p.avatar,
    ...(frame ? { frame } : {}),
    ...(isPlus(p) ? { plus: true } : {}),
  };
};

/**
 * Tela do duelo online (referência: docs/referencias/duelo-redesenho/referencia-duelo-v2.png):
 * "Minhas partidas" no topo, depois "Procurar oponente" e o cartão "Jogar com um amigo" (criar
 * partida abre uma tela própria; entrar com código abre o campo do código no próprio cartão).
 */
export function OnlineLobby() {
  const player = usePlayer((s) => s.player);
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  // "Entrar com código" abre o campo do código dentro do cartão do amigo (já aberto quando o
  // atalho da tela inicial larga chega com ?entrar=1).
  const [search] = useSearchParams();
  const [joining, setJoining] = useState(() => search.get("entrar") === "1");
  const wide = useSideNavWeb();
  // Web em tela larga: o modo do duelo escolhido no próprio cartão (no celular, só cruzadas aqui).
  const [duelMode, setDuelMode] = useState<"classic" | "builder">("classic");
  // Na tela larga o campo do código fica sempre aberto, embaixo do "Criar partida"; no largo
  // compacto (web deitada baixa) ele abre pelo botão, como no celular, para caber sem rolar.
  const compact = useCompactWeb();
  const codeOpen = joining || (wide && !compact);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<OnlineRoom | null>(null);
  /** Entrar por código sem os avisos ligados: a tela que pede para ligar vem antes. */
  const [pushGate, setPushGate] = useState(false);
  if (!onlineAvailable())
    return (
      <div className="page-heading">
        <span className="eyebrow">{T.eyebrow}</span>
        <h1>{T.playWithFriend}</h1>
        <p>{T.notAvailable}</p>
        <Link to="/casual">{T.back}</Link>
      </div>
    );
  const run = async (
    action: (b: OnlineBackend, uid: string) => Promise<void>,
  ) => {
    setBusy(true);
    setError("");
    try {
      const backend = await onlineBackend();
      await action(backend, await backend.uid());
    } catch (e) {
      setError(onlineErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const enter = (backend: OnlineBackend, uid: string) =>
    backend.join(code, seatOf(uid, player)).then((result) => {
      if (result.ok) {
        track("online_room_joined");
        navigate(`/online/${code}`);
      } else
        setError(
          result.reason === "missing"
            ? T.missing
            : result.reason === "full"
              ? T.full
              : result.reason === "invite"
                ? T.inviteOnly
                : T.over,
        );
    });
  // Sala com tempo ou aposta: o convidado vê as regras antes de entrar.
  const join = async (checked = false) => {
    // Sala por turnos: sem os avisos ligados, a tela que pede para ligar vem antes.
    if (!checked && (await duelPushBlocked().catch(() => false)))
      return setPushGate(true);
    void enableDuelPush({ ask: true, from: "entrar" }).catch(() => {});
    return run(async (backend, uid) => {
      const room = await backend.peek(code);
      const member = room && (room.host.uid === uid || room.guest?.uid === uid);
      const rules = room?.rules ?? NO_RULES;
      if (room && ofBlocked(room, uid)) {
        setError(safetyT.roomOfBlocked);
        return;
      }
      if (room && betBlocked(room, uid)) {
        setError(T.betNotHere);
        return;
      }
      // Também quando a sala é em outro idioma: as pistas vêm no idioma de quem criou.
      if (
        room &&
        !member &&
        (rules.bet || rules.turnSeconds || roomLang(room) !== serverLang())
      ) {
        setPreview(room);
        return;
      }
      await enter(backend, uid);
    });
  };
  const confirmJoin = () => run((backend, uid) => enter(backend, uid));
  return (
    <>
      <div className="page-heading">
        <span className="eyebrow">{T.eyebrow}</span>
        <h1>{T.duelTitle}</h1>
      </div>
      <div className="page-scroll online-scroll">
        <MyMatches wide={wide} />
        <section
          className="online-card online-quick"
          aria-label={T.findOpponent}
        >
          {wide && (
            <span className="duel-card-faces" aria-hidden="true">
              <img
                className="duel-face me"
                src="/art/opponents/jogador-happy.webp"
                alt=""
                draggable={false}
              />
              <img
                className="duel-vs"
                src="/art/duelo/vs.webp"
                alt=""
                draggable={false}
              />
              <img
                className="duel-face friend"
                src="/art/opponents/latina-happy.webp"
                alt=""
                draggable={false}
              />
            </span>
          )}
          {wide && builderEnabled() && (
            <div
              className="track-switch"
              role="tablist"
              aria-label={BT.chooseMode}
            >
              {(["classic", "builder"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={m === duelMode}
                  className={m === duelMode ? "selected" : ""}
                  onClick={() => setDuelMode(m)}
                >
                  {m === "builder" ? BT.mode : BT.classic}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="button primary online-quick-cta"
            onClick={() => {
              track("online_search_cta");
              if (duelMode === "builder") {
                track("duel_mode", { mode: "builder", preset: "rapida" });
                navigate("/construtor/online/buscar?tipo=rapida");
              } else navigate("/online/procurar");
            }}
          >
            <Search size={22} aria-hidden="true" /> {T.findOpponent}
          </button>
          <p className="online-hint">{T.findOpponentSub}</p>
        </section>
        <section
          className="online-card online-friend"
          aria-labelledby="online-friend-title"
        >
          <h2 id="online-friend-title">{T.playWithFriend}</h2>
          {!codeOpen ? (
            <div className="online-friend-actions">
              <button
                type="button"
                className="button online-create"
                onClick={() => navigate("/online/nova")}
              >
                {T.createMatch}
              </button>
              <button
                type="button"
                className="button online-join"
                onClick={() => {
                  setJoining(true);
                  setError("");
                }}
              >
                {T.joinWithCode}
              </button>
            </div>
          ) : pushGate ? (
            <DuelPushGate
              from="entrar"
              onReady={() => {
                setPushGate(false);
                void join(true);
              }}
              onBack={() => setPushGate(false)}
            />
          ) : preview ? (
            <RulesPreview
              room={preview}
              coins={player.coins}
              busy={busy}
              onJoin={() => void confirmJoin()}
              onBack={() => setPreview(null)}
            />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (code.length === CODE_LENGTH) void join();
              }}
            >
              {wide && (
                <button
                  type="button"
                  className="button online-create"
                  onClick={() => navigate("/online/nova")}
                >
                  {T.createMatch}
                </button>
              )}
              <label className="online-code-field">
                {T.matchCode}
                <span className="online-code-boxes">
                  <input
                    value={code}
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoFocus={!wide}
                    maxLength={CODE_LENGTH + 2}
                    onChange={(e) => setCode(cleanCode(e.target.value))}
                  />
                  {Array.from({ length: CODE_LENGTH }, (_, i) => (
                    <i
                      key={i}
                      aria-hidden="true"
                      className={
                        i === Math.min(code.length, CODE_LENGTH - 1)
                          ? "next"
                          : ""
                      }
                    >
                      {code[i] ?? ""}
                    </i>
                  ))}
                </span>
              </label>
              {!wide && <p className="online-hint">{T.codeHint}</p>}
              <button
                type="submit"
                className={`button ${wide ? "online-join" : "primary"}`}
                disabled={busy || code.length !== CODE_LENGTH}
              >
                <Users size={20} aria-hidden="true" />{" "}
                {wide ? T.joinWithCode : T.join}
              </button>
              <button
                type="button"
                hidden={wide}
                className="button online-ghost"
                onClick={() => {
                  setJoining(false);
                  setCode("");
                  setError("");
                }}
              >
                <ArrowLeft size={18} aria-hidden="true" /> {T.closeJoin}
              </button>
            </form>
          )}
          {error && (
            <p className="online-error" role="alert">
              {error}
            </p>
          )}
          <RecaptchaNotice />
        </section>
        {/* Web em tela larga: desafios enviados, rivais e liga numa coluna ao lado. */}
        {wide && <WideOnlineSide />}
      </div>
    </>
  );
}

/** "Minhas partidas": os duelos por turnos do jogador numa faixa que rola para o lado, a vez dele primeiro. */
function MyMatches({ wide = false }: { wide?: boolean }) {
  // Os desafios enviados ficam só na tela inicial (faixa do card do duelo + bottom sheet).
  const sentCodes = new Set(useSentChallenges().map((m) => m.code));
  const items = useMatchItems().filter((m) => !sentCodes.has(m.code));
  // Na tela larga a coluna das partidas fica sempre no lugar, com um aviso quando está vazia.
  if (!items.length)
    return wide ? (
      <section
        className="online-card online-matches"
        aria-labelledby="my-matches-title"
      >
        <h2 id="my-matches-title">
          <Gamepad2 aria-hidden="true" /> {T.myMatches}
        </h2>
        <p className="online-hint">{wideT.matchesEmpty}</p>
      </section>
    ) : null;
  const chip = ({ room, state }: MatchItem) =>
    state === "yourTurn"
      ? T.yourTurn
      : state === "theirTurn"
        ? T.theirTurnChip
        : state === "waiting"
          ? roomSource(room) === "busca"
            ? T.queuedChip
            : T.waitingChip
          : T.endedChip;
  // Texto completo para leitor de tela (nome, prazo e código ficam fora do cartão pequeno).
  const label = ({ room, state, rival, code }: MatchItem) =>
    state === "yourTurn"
      ? T.yourTurn
      : state === "theirTurn"
        ? T.theirTurnShort(rivalProfile(rival).name, hoursLeft(room) ?? 48)
        : state === "waiting"
          ? roomSource(room) === "busca"
            ? T.queued
            : T.waitingShort(code)
          : T.endedShort;
  return (
    <section
      className="online-card online-matches"
      aria-labelledby="my-matches-title"
    >
      <h2 id="my-matches-title">
        {wide && <Gamepad2 aria-hidden="true" />} {T.myMatches}
      </h2>
      <ul>
        {items.map((m) => {
          const builder = (m.room as { mode?: string }).mode === "builder";
          const name = m.rival
            ? rivalProfile(m.rival).name
            : roomSource(m.room) === "busca"
              ? T.opponent
              : T.yourFriend;
          return (
            <li key={m.code}>
              <Link
                className={`online-match ${m.state}`}
                to={
                  builder ? `/construtor/online/${m.code}` : `/online/${m.code}`
                }
                aria-label={`${name}: ${label(m)}`}
              >
                {m.rival ? (
                  <OpponentAvatar
                    opponent={avatarOf(m.rival.avatar)}
                    size={44}
                  />
                ) : (
                  <em className="online-match-unknown" aria-hidden="true">
                    ?
                  </em>
                )}
                <b {...CLARITY_MASK}>{name}</b>
                <span className="online-match-state">{chip(m)}</span>
                <span className={`mode-badge ${builder ? "" : "classic"}`}>
                  {builder ? BT.modeBadge : BT.classicBadge}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Online na tela larga: desafios enviados (embaixo das partidas), rivais recentes e a liga. */
function WideOnlineSide() {
  const sent = useSentChallenges();
  return (
    <>
      <section className="online-card online-sent" aria-label={T.sentTitle}>
        <h2>
          <Send aria-hidden="true" /> {T.sentTitle}
        </h2>
        <SentChallengesList items={sent} showEmpty />
      </section>
      <section className="online-card online-rivals" aria-label={RT.title}>
        <h2>
          <Users aria-hidden="true" /> {RT.title}
        </h2>
        <RivalsList />
      </section>
      <section className="online-card online-league" aria-label={wideT.league}>
        <h2>
          <Trophy aria-hidden="true" /> {wideT.league}
        </h2>
        <LeagueHomeCard />
      </section>
    </>
  );
}

type Loaded =
  | { kind: "loading" }
  | { kind: "error"; text: string }
  | { kind: "ready"; backend: OnlineBackend; uid: string };

/** No iPhone não há aposta: quem ainda não está na sala com aposta não entra (services/ios). */
const betBlocked = (room: OnlineRoom, uid: string) =>
  !chanceAllowed() && !!room.rules?.bet && !roleOf(room, uid);

/** Sala de quem o jogador bloqueou e em que ele ainda não está: não entra. */
const ofBlocked = (room: OnlineRoom, uid: string) =>
  !roleOf(room, uid) && isBlocked(usePlayer.getState().player, room.host.uid);
/** A procura não vê as salas de quem o jogador bloqueou. */
const notBlocked = (entries: LobbyEntry[]) =>
  entries.filter((e) => !isBlocked(usePlayer.getState().player, e.uid));

/** Regras da sala em uma linha: tema, tabuleiro, tempo por jogada e aposta. */
function RulesSummary({
  room,
}: {
  room: Pick<OnlineRoom, "puzzleId" | "rules" | "grid" | "lang">;
}) {
  const rules = room.rules ?? NO_RULES;
  const clues = roomLang(room);
  const grid = roomPuzzle(room);
  const size = BOARD_SIZES.find((s) => grid && s.id === sizeOf(grid));
  return (
    <ul className="online-rules" aria-label={T.rulesAria}>
      <li>
        {T.themeLabel} <b>{roomThemeName(room) ?? T.surprise}</b>
      </li>
      {size && (
        <li>
          {T.boardLabel}{" "}
          <b>
            {size.cols}×{size.rows} · {size.nome}
          </b>
        </li>
      )}
      {clues !== serverLang() && (
        <li>
          {T.langLabel} <b>{T.langName[clues]}</b>
        </li>
      )}
      {rules.turnSeconds ? (
        <li>
          <Timer size={16} aria-hidden="true" /> {T.turnLabel}{" "}
          <b>{turnLabel(rules.turnSeconds)}</b>
        </li>
      ) : (
        <li>
          <Timer size={16} aria-hidden="true" /> {T.deadlineLabel}{" "}
          <b>{T.deadline}</b>
        </li>
      )}
      {chanceAllowed() && (
        <li>
          <CoinIcon size={16} /> {T.betLabel}{" "}
          <b>{rules.bet ? T.betCoins(rules.bet) : T.noBet}</b>
        </li>
      )}
    </ul>
  );
}

/** Convidado: as regras da sala antes de entrar (e se ele tem moedas para a aposta). */
function RulesPreview({
  room,
  coins,
  busy,
  onJoin,
  onBack,
}: {
  room: OnlineRoom;
  coins: number;
  busy: boolean;
  onJoin: () => void;
  onBack: () => void;
}) {
  const bet = room.rules?.bet ?? 0;
  const short = coins < bet;
  return (
    <div className="online-preview">
      <h2 {...CLARITY_MASK}>{T.matchOf(room.host.name)}</h2>
      <RulesSummary room={room} />
      {roomLang(room) !== serverLang() && (
        <p className="online-hint">{T.otherLang(T.langName[roomLang(room)])}</p>
      )}
      {bet > 0 && (
        <p className="online-hint">
          {short ? T.cantBet(coins, bet) : T.winnerTakes(2 * bet, coins)}
        </p>
      )}
      <button
        type="button"
        className="button primary"
        disabled={busy || short}
        onClick={onJoin}
      >
        <Swords size={20} aria-hidden="true" />{" "}
        {bet ? T.joinAndBet(bet) : T.joinMatch}
      </button>
      <button type="button" className="button online-ghost" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> {T.back}
      </button>
    </div>
  );
}

/** Configuração da partida (quem cria): tamanho do tabuleiro, tempo por jogada e aposta, depois cria a sala. */
export function OnlineSetup() {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const navigate = useNavigate();
  const [search] = useSearchParams();
  // Tema escolhido aqui mesmo (os criados com a IA têm o id "ia:<tema>"); o link pode trazer um.
  const [pick, setPick] = useState(() => {
    const ia = search.get("temaIA");
    return ia ? `ia:${ia}` : (search.get("tema") ?? SURPRISE_THEME);
  });
  const temasIA = temasDoIdioma(useTemasIA((s) => s.temas));
  const chosenTheme = pick.startsWith("ia:") ? SURPRISE_THEME : pick;
  // Tema criado com a IA: a grade é montada no aparelho e vai inteira na sala (o amigo não precisa
  // ter o tema). Só 6×6 e 7×7.
  const temaIA = useTemasIA((s) =>
    pick.startsWith("ia:")
      ? s.temas.find((t) => t.id === pick.slice(3))
      : undefined,
  );
  const [boardIA, setBoardIA] = useState<TemaIASize>("6x6");
  // Desafio direto (do perfil de outro jogador): só ele pode entrar na sala.
  const inviteUid = search.get("desafio")?.trim() || undefined;
  const inviteName = (search.get("nome")?.trim() || "?").slice(0, 30);
  // Desafio direto com o Construtor ligado: escolhe a modalidade antes.
  const [builderMode, setBuilderMode] = useState(
    search.get("modo") === "construtor",
  );
  // Tamanho: começa no médio quando o tema tem (os temas do Casual têm todos). Qualquer tamanho
  // pode ser escolhido; se o tema não tiver aquele, a partida vira Surpresa (com aviso).
  const [board, setBoard] = useState<BoardSize>(() => {
    const first = search.get("tema") ?? SURPRISE_THEME;
    const sizes = themeSizes(first);
    return sizes.includes(DEFAULT_BOARD)
      ? DEFAULT_BOARD
      : (sizes.at(-1) ?? DEFAULT_BOARD);
  });
  const themeFits = useMemo(
    () => themeSizes(chosenTheme).includes(board),
    [chosenTheme, board],
  );
  const theme = themeFits ? chosenTheme : SURPRISE_THEME;
  const themeName =
    temaIA?.nome ??
    onlineThemes().find((t) => t.id === theme)?.nome ??
    T.surprise;
  // Por turnos: sem relógio por jogada (vale o prazo de 48 h, igual para todas as salas).
  const turnSeconds = 0;
  const [bet, setBet] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Desafio direto: só entre jogadores do mesmo idioma (o perfil público diz o do convidado).
  const [otherLang, setOtherLang] = useState<string>();
  useEffect(() => {
    if (!inviteUid) return;
    let alive = true;
    void loadProfile(inviteUid)
      .then((p) => {
        if (alive && p?.lang && p.lang !== serverLang()) setOtherLang(p.lang);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [inviteUid]);
  const create = async () => {
    // Duelo por turnos: sem permissão de avisos, pede já ao criar a sala (o aviso "sua vez" depende dela).
    void enableDuelPush({ ask: true, from: "criar" }).catch(() => {});
    setBusy(true);
    setError("");
    try {
      const backend = await onlineBackend();
      const uid = await backend.uid();
      const invite =
        inviteUid && inviteUid !== uid
          ? { uid: inviteUid, name: inviteName }
          : undefined;
      const iaGrid = temaIA ? gradeParaJogar(temaIA.id, boardIA) : undefined;
      if (temaIA && !iaGrid) {
        setError(temaIAT.errGrid);
        return;
      }
      const puzzle =
        (iaGrid &&
          useTemasIA
            .getState()
            .temas.find((t) => t.id === temaIA?.id)
            ?.grades.find((g) => g.id === iaGrid)) ||
        pickOnlinePuzzle(theme, Math.random, board);
      // O código é sorteado; se já existir uma sala com ele, sorteia outro.
      for (let attempt = 0; attempt < 5; attempt++) {
        const fresh = newCode();
        const room: OnlineRoom = {
          code: fresh,
          puzzleId: puzzle.id,
          grid: puzzle,
          ...(temaIA ? { themeName: temaIA.nome } : {}),
          lang: serverLang(),
          host: seatOf(uid, player),
          status: "waiting",
          rev: 0,
          rules: { turnSeconds, bet },
          ...(invite ? { invite } : {}),
          state: startOnline(puzzle.id, `${fresh}:${Date.now()}`, puzzle),
        };
        if (!(await backend.create(room))) continue;
        // Uma partida antiga com o mesmo código não pode ser retomada por engano.
        update((p) => {
          const sessions = { ...p.sessions };
          delete sessions[sessionKeyOf(fresh)];
          return { ...p, sessions };
        });
        track("online_room_created", {
          theme: temaIA
            ? "tema_ia"
            : (themeOfPuzzle(puzzle.id)?.id ?? "aventura"),
          theme_choice: temaIA ? "tema_ia" : chosenTheme,
          board: sizeOf(puzzle) ?? board,
          turn_seconds: turnSeconds,
          bet,
        });
        if (invite) {
          track("challenge_sent", { bet });
          void enableDuelPush({ ask: true });
        }
        navigate(`/online/${fresh}`, { replace: true });
        return;
      }
      setError(onlineErrorText(undefined));
    } catch (e) {
      setError(onlineErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const builderPick = !!inviteUid && builderEnabled();
  return (
    <>
      <div className="page-heading online-setup-heading">
        <button
          type="button"
          className="online-back"
          aria-label={T.back}
          onClick={() => (inviteUid ? navigate(-1) : navigate("/online"))}
        >
          <ArrowLeft size={22} aria-hidden="true" />
        </button>
        <h1>{T.createMatch}</h1>
      </div>
      <div className="page-scroll online-scroll">
        <section
          className="online-card online-setup"
          aria-label={T.createMatch}
        >
          <div className="online-versus" aria-hidden="true">
            <span>
              <OpponentAvatar opponent={avatarOf(player.avatar)} size={60} />
              <b {...CLARITY_MASK}>{player.name.trim() || T.you}</b>
            </span>
            <i>VS</i>
            <span>
              <em>?</em>
              <b>{inviteUid ? inviteName : T.yourFriend}</b>
            </span>
          </div>
          {builderPick && (
            <>
              <h2>{T.modeTitle}</h2>
              <ModeTabs builder={builderMode} onChange={setBuilderMode} />
            </>
          )}
          {builderPick && builderMode ? (
            <BuilderChallenge invite={{ uid: inviteUid, name: inviteName }} />
          ) : (
            <>
              <h2 id="online-theme-title">{T.themeTitle}</h2>
              <ThemeCarousel
                label={T.themeTitle}
                labelledBy="online-theme-title"
              >
                {onlineThemes().flatMap((t) => [
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={pick === t.id}
                    className={pick === t.id ? "selected" : ""}
                    onClick={() => setPick(t.id)}
                  >
                    {t.id === SURPRISE_THEME ? (
                      <span className="online-theme-art surprise">
                        <Dices size={30} aria-hidden="true" />
                      </span>
                    ) : (
                      <AssetImage
                        className="online-theme-art"
                        src={themeArt(t)}
                        alt=""
                        width={96}
                        height={96}
                        draggable={false}
                      />
                    )}
                    {t.nome.split(" ")[0]}
                  </button>,
                  // "Crie seu tema" logo depois de Surpresa: abre a criação com a IA.
                  ...(t.id === SURPRISE_THEME
                    ? [
                        <Link
                          key="criar-tema"
                          to="/casual/tema"
                          className="online-theme-create"
                          onClick={() => track("online_theme_create")}
                        >
                          <span className="online-theme-art tema-ia-art">
                            <Sparkles size={28} aria-hidden="true" />
                          </span>
                          {T.createOwnTheme}
                        </Link>,
                      ]
                    : []),
                ])}
                {temasIA.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={pick === `ia:${t.id}`}
                    aria-label={`${temaIAT.friendThemeOption}: ${t.nome}`}
                    className={pick === `ia:${t.id}` ? "selected" : ""}
                    onClick={() => setPick(`ia:${t.id}`)}
                  >
                    <span className="online-theme-art tema-ia-art">
                      <Sparkles size={28} aria-hidden="true" />
                    </span>
                    {t.nome.split(" ")[0]}
                  </button>
                ))}
              </ThemeCarousel>
              {temaIA ? (
                <BoardSizePicker
                  compact
                  value={boardIA}
                  onChange={(s) => setBoardIA(s as TemaIASize)}
                  only={TEMA_IA_SIZES.map((s) => s.id)}
                />
              ) : (
                <BoardSizePicker compact value={board} onChange={setBoard} />
              )}
              {!temaIA && !themeFits && (
                <p className="online-hint">{T.themeNoSize}</p>
              )}
              {chanceAllowed() && (
                <>
                  <Choices
                    title={T.bet}
                    options={BET_OPTIONS}
                    value={bet}
                    label={(v) => (v ? String(v) : T.none)}
                    disabled={(v) => v > player.coins}
                    onChange={setBet}
                  />
                  <p className="online-hint" role="status">
                    {bet
                      ? T.eachBets(bet, 2 * bet, player.coins)
                      : T.noBetMatch(player.coins)}
                  </p>
                </>
              )}
              <button
                type="button"
                className="button primary"
                disabled={busy || bet > player.coins || !!otherLang}
                onClick={() => void create()}
              >
                <Swords size={20} aria-hidden="true" />{" "}
                {inviteUid ? T.sendChallenge : T.createAndCall}
              </button>
              {otherLang && (
                <p className="online-error" role="alert">
                  {T.challengeOtherLang(inviteName, T.langName[otherLang])}
                </p>
              )}
              {error && (
                <p className="online-error" role="alert">
                  {error}
                </p>
              )}
              <RecaptchaNotice />
            </>
          )}
        </section>
      </div>
    </>
  );
}

/**
 * A sala pelo código: a do servidor ou, se o código é de uma partida da procura em que ninguém
 * chegou, essa partida guardada no aparelho (para quem joga, as duas são duelos ao vivo).
 */
export function OnlineMatch() {
  const code = cleanCode(useParams().code ?? "");
  const bot = usePlayer((s) => s.player.botRooms?.[code]);
  return bot ? <BotMatch code={code} room={bot} /> : <LiveMatch code={code} />;
}

/** A sala: espera o amigo, joga a partida e mostra o fim (resultado ou abandono). */
function LiveMatch({ code }: { code: string }) {
  const { player, update } = usePlayer();
  const navigate = useNavigate();
  const [conn, setConn] = useState<Loaded>({ kind: "loading" });
  const [room, setRoom] = useState<OnlineRoom | null | undefined>(undefined);
  const [copied, setCopied] = useState("");
  /** Quem está com esta partida aberta agora (presença na sala): o rival ganha a bolinha verde. */
  const [online, setOnline] = useState<string[]>([]);
  const me = useRef(player);
  me.current = player;

  // Conecta, entra (ou volta) na sala e passa a acompanhá-la.
  useEffect(() => {
    let alive = true;
    let stop = () => {};
    void (async () => {
      try {
        const backend = await onlineBackend();
        const uid = await backend.uid();
        // O link do convite cai direto aqui, sem a tela de regras.
        if (!chanceAllowed() || Object.keys(me.current.blocked ?? {}).length) {
          const found = await backend.peek(code);
          if (!alive) return;
          if (found && ofBlocked(found, uid)) {
            setConn({ kind: "error", text: safetyT.roomOfBlocked });
            return;
          }
          if (found && betBlocked(found, uid)) {
            setConn({ kind: "error", text: T.betNotHere });
            return;
          }
        }
        const joined = await backend.join(code, seatOf(uid, me.current));
        if (!alive) return;
        if (!joined.ok) {
          setConn({
            kind: "error",
            text:
              joined.reason === "missing"
                ? T.missing
                : joined.reason === "full"
                  ? T.full
                  : joined.reason === "invite"
                    ? T.inviteOnly
                    : T.over,
          });
          return;
        }
        setConn({ kind: "ready", backend, uid });
        // Por turnos: ninguém precisa estar conectado ao mesmo tempo (vale o prazo de 48 h), mas a
        // presença mostra quem está com a partida aberta agora (bolinha verde no rosto do rival).
        // Ela só muda ao entrar e ao sair da tela: pouco tráfego.
        const stopRoom = backend.watch(code, (r) => alive && setRoom(r));
        const stopPresence = backend.presence(
          code,
          uid,
          (uids) => alive && setOnline(uids),
        );
        stop = () => {
          stopRoom();
          stopPresence();
        };
      } catch (e) {
        if (alive) setConn({ kind: "error", text: onlineErrorText(e) });
      }
    })();
    return () => {
      alive = false;
      stop();
    };
  }, [code]);

  const uid = conn.kind === "ready" ? conn.uid : undefined;
  const backend = conn.kind === "ready" ? conn.backend : undefined;
  const role = room && uid ? roleOf(room, uid) : undefined;
  const puzzle = roomPuzzle(room);
  const engine = useMemo(
    () => (puzzle ? new PuzzleEngine(puzzle) : undefined),
    [puzzle],
  );
  const sessionKey = sessionKeyOf(code);
  const view = room && role ? toView(room.state, role) : undefined;
  const stored = player.sessions[sessionKey];
  const rival = room && role ? rivalSeat(room, role) : undefined;
  const rivalOnline = !!rival && online.includes(rival.uid);
  const botWhileWait =
    !!room &&
    !!rival &&
    room.status === "playing" &&
    roomSource(room) === "busca" &&
    turnUid(room) !== uid &&
    !rivalOnline;

  // Quem estava na vez passou do prazo: a partida acaba e o outro vence (qualquer um dos dois grava).
  const timedOut = room ? timedOutUid(room) : undefined;
  useEffect(() => {
    if (!timedOut || !backend) return;
    track("online_timeout", { mine: timedOut === uid });
    void backend.abandon(code, timedOut, ROOM_TIMEOUT).catch(() => {});
  }, [timedOut, backend, code, uid]);

  // Uma vez confirmada aqui que não chegou ao servidor (queda de rede) é enviada de novo.
  const send = (next: Session) => {
    if (!backend || !room || !role) return;
    track("online_turn_sent", {
      rev: next.versus.rngCount,
      match_source: roomSource(room),
    });
    void backend
      .play({
        ...room,
        rev: next.versus.rngCount,
        state: toShared(next, role),
        status: engine?.complete(next) ? "finished" : "playing",
      })
      .catch(() => {});
  };
  const pendingRev = stored?.versus.rngCount;
  useEffect(() => {
    if (!room || room.status !== "playing" || !stored) return;
    if (stored.versus.rngCount === room.rev + 1 && !stored.history.length)
      send(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRev, room?.rev, room?.status]);

  // Partida em andamento entra em "Minhas partidas" (e o jogador recebe o aviso quando for a vez
  // dele). Acabou (e o jogador está vendo o resultado aqui) ou não é dele: sai da lista.
  const live = isLive(room);
  // Duelo por turnos: pede (uma vez) a permissão de avisar quando for a vez dele.
  useEffect(() => {
    if (live && role) void enableDuelPush({ ask: true });
  }, [live, role]);
  useEffect(() => {
    if (room === undefined) return;
    const p = usePlayer.getState().player;
    const listed = p.onlineMatches?.includes(code);
    if (live && role && (!listed || p.activeOnline === code))
      update((q) => withMatch({ ...q, activeOnline: undefined }, code));
    if ((!live || !role) && (listed || p.activeOnline === code))
      update((q) => withoutMatch(q, code));
  }, [live, role, room, code, update]);

  // Sala parada há muito tempo (ninguém entrou ou ninguém joga): encerra sem vencedor.
  const expired = !!room && isExpired(room);
  useEffect(() => {
    if (expired && backend) void backend.expire(code).catch(() => {});
  }, [expired, backend, code]);

  // O amigo abandonou: a vitória (e as moedas dela) fica com quem ficou, uma vez só.
  const wonByForfeit = wonByForfeitOf(room, uid);
  useEffect(() => {
    if (!wonByForfeit) return;
    coinSource("online");
    update((p) =>
      sessionKey in p.duels
        ? p
        : addLeagueXp(
            {
              ...p,
              coins: p.coins + economy.duel.win,
              duels: { ...p.duels, [sessionKey]: "win" },
            },
            LEAGUE_XP.onlineWin,
          ),
    );
  }, [wonByForfeit, sessionKey, update]);

  // Partida terminada: quem criou a sala ganha as moedas de convite deste amigo (uma vez por amigo).
  const friend = role === "host" ? room?.guest?.uid : undefined;
  const [inviteEarned, setInviteEarned] = useState(0);
  useEffect(() => {
    if (room?.status !== "finished" || !friend) return;
    const reward = inviteReward(
      usePlayer.getState().player.invitedFriends,
      friend,
    );
    if (!reward) return;
    coinSource("convite");
    update((p) => ({
      ...p,
      coins: p.coins + reward,
      invitedFriends: [...(p.invitedFriends ?? []), friend],
    }));
    setInviteEarned(reward);
    track("invite_rewarded");
  }, [room?.status, friend, update]);

  // Aposta: cada um reserva a sua quando a partida começa; no fim, quem venceu leva as duas, o
  // empate devolve a de cada um e quem abandonou perde a sua. Uma vez por sala.
  const bet = room?.rules?.bet ?? 0;
  const [betResult, setBetResult] = useState<number | null>(null);
  useEffect(() => {
    if (!bet || !role || !room || !uid) return;
    const reserved = usePlayer.getState().player.wagers?.[code];
    if (room.status === "playing" && reserved === undefined) {
      if (!chanceAllowed()) return;
      coinSource("aposta");
      update((p) => ({
        ...p,
        coins: Math.max(0, p.coins - bet),
        wagers: { ...p.wagers, [code]: bet },
      }));
      track("online_bet_placed", { bet });
      return;
    }
    if (reserved === undefined) return;
    let result: "win" | "draw" | "loss" | undefined;
    if (room.status === "abandoned")
      result = endedWithoutMatch(room.endedBy)
        ? "draw"
        : room.left !== uid
          ? "win"
          : "loss";
    if (room.status === "finished") {
      const mine = toView(room.state, role).scores;
      result = mine.p > mine.ai ? "win" : mine.p === mine.ai ? "draw" : "loss";
    }
    if (!result) return;
    const payout = betPayout(reserved, result);
    coinSource("aposta");
    update((p) => {
      const wagers = { ...p.wagers };
      delete wagers[code];
      return { ...p, coins: p.coins + payout, wagers };
    });
    setBetResult(payout - reserved);
  }, [bet, role, room, uid, code, update]);

  // Rivais recentes: a pessoa do outro lado entra na lista da tela inicial e o resultado vai para o
  // placar contra ela (uma vez por sala).
  useEffect(() => {
    if (!room || !role || !uid || !rival || rival.uid === uid) return;
    if (room.status === "waiting") return;
    let result: RivalResult | undefined;
    if (room.status === "finished") {
      const s = toView(room.state, role).scores;
      result = s.p > s.ai ? "win" : s.p === s.ai ? "draw" : "loss";
    }
    if (
      room.status === "abandoned" &&
      room.left &&
      !endedWithoutMatch(room.endedBy)
    )
      result = room.left === uid ? "loss" : "win";
    const record = (book: RivalBook | undefined) => {
      const next = withRival(book, rival, room.updatedAt ?? Date.now());
      return result ? withRivalResult(next, rival.uid, code, result) : next;
    };
    const now = usePlayer.getState().player.rivals;
    if (record(now) === now) return;
    update((p) => ({ ...p, rivals: record(p.rivals) }));
  }, [room, role, uid, rival, code, update]);

  // Mensagens rápidas da sala (a última de cada um).
  const [chat, setChat] = useState<Record<string, ChatLine>>({});
  useEffect(() => {
    if (!backend?.hear || !role) return;
    return backend.hear(code, setChat);
  }, [backend, code, role]);
  const lastSaid = useRef(0);
  const say = (id: ChatId) => {
    if (!backend?.say || !uid || !canSay(lastSaid.current)) return false;
    lastSaid.current = Date.now();
    track("duel_chat_sent", { message: id });
    setChat((c) => ({ ...c, [uid]: { m: id, at: Date.now() } }));
    void backend.say(code, uid, id).catch(() => {});
    return true;
  };

  const heading = (
    title: string,
    text: string,
    extra?: React.ReactNode,
    back = true,
  ) => (
    <div className="page-heading online-state">
      <span className="eyebrow">{T.eyebrow}</span>
      <h1>{title}</h1>
      <p>{text}</p>
      {extra}
      {back && (
        <Link className="button online-ghost" to="/online">
          <ArrowLeft size={18} aria-hidden="true" /> {T.back}
        </Link>
      )}
    </div>
  );
  if (conn.kind === "error") return heading(T.cantJoin, conn.text);
  if (conn.kind === "loading" || room === undefined)
    return heading(T.joining, T.oneMoment);
  if (room === null) return heading(T.notFound, T.notFoundText);
  if (!role || !uid || !backend || !puzzle || !engine || !view)
    return heading(T.cantJoin, T.full);

  const invitesLeft = economy.inviteMax - (player.invitedFriends ?? []).length;
  if (room.status === "waiting" && room.invite) {
    // Desafio direto: não há código para mandar; o convidado recebe o aviso.
    return heading(
      T.waitingFor(room.invite.name),
      T.challengeSent(room.invite.name),
      <>
        <p className="online-hint">{T.waitingAsync}</p>
        <RulesSummary room={room} />
        <div className="online-actions">
          <Link className="button online-ghost" to="/online">
            <ArrowLeft size={18} aria-hidden="true" /> {T.back}
          </Link>
          <button
            type="button"
            className="button online-danger"
            onClick={() => {
              // Ninguém entrou: apaga a sala e devolve a aposta (abandonar contava como derrota).
              void cancelChallenge(code, "espera")
                .then((ok) => ok && navigate("/online", { replace: true }))
                .catch(() => {});
            }}
          >
            <X size={18} aria-hidden="true" /> {T.cancel}
          </button>
        </div>
      </>,
      false,
    );
  }
  if (room.status === "waiting") {
    const note = (ok: boolean, text: string) =>
      setCopied(ok ? text : T.copyFailed);
    return heading(
      T.callFriend,
      T.sendCode,
      <>
        <p className="online-hint">{T.waitingAsync}</p>
        <output className="online-code" aria-label={T.codeAria(code)}>
          {code}
        </output>
        <RulesSummary room={room} />
        <button
          type="button"
          className="button primary"
          onClick={() =>
            void shareText(inviteText(code)).then(
              (r) => r === "copied" && note(true, T.inviteCopied),
            )
          }
        >
          <Share2 size={20} aria-hidden="true" /> {T.shareInvite}
        </button>
        <button
          type="button"
          className="button online-ghost"
          onClick={() =>
            void copyText(code).then((ok) => note(ok, T.codeCopied))
          }
        >
          <Copy size={18} aria-hidden="true" /> {T.copyCode}
        </button>
        {invitesLeft > 0 && (
          <p className="online-invite-bonus">
            <CoinIcon size={18} /> {T.inviteBonus(economy.invite, invitesLeft)}
          </p>
        )}
        <p className="online-status" role="status">
          {copied}
        </p>
        <div className="online-actions">
          <Link className="button online-ghost" to="/online">
            <ArrowLeft size={18} aria-hidden="true" /> {T.back}
          </Link>
          <button
            type="button"
            className="button online-danger"
            onClick={() => {
              // Ninguém entrou: apaga a sala e devolve a aposta (abandonar contava como derrota).
              void cancelChallenge(code, "espera")
                .then((ok) => ok && navigate("/online", { replace: true }))
                .catch(() => {});
            }}
          >
            <X size={18} aria-hidden="true" /> {T.cancel}
          </button>
        </div>
      </>,
      false,
    );
  }

  if (room.status === "abandoned")
    return wonByForfeit
      ? heading(
          T.victory,
          room.endedBy === ROOM_TIMEOUT
            ? T.rivalTimedOut(rivalProfile(rival).name, economy.duel.win)
            : T.rivalLeft(rivalProfile(rival).name, economy.duel.win),
        )
      : heading(
          T.matchEnded,
          room.endedBy === ROOM_DECLINED
            ? T.declined(room.invite?.name ?? rivalProfile(rival).name)
            : room.endedBy === ROOM_EXPIRED
              ? T.expired
              : room.endedBy === ROOM_TIMEOUT
                ? T.youTimedOut(rivalProfile(rival).name)
                : room.endedBy && room.endedBy !== uid
                  ? T.rivalEnded(
                      rivalProfile(rival).name,
                      RIVAL_OFFLINE_MS / 60_000,
                    )
                  : T.youLeft,
        );

  return (
    <>
      {roomLang(room) !== serverLang() && (
        <div className="online-banner" role="note">
          <span>{T.otherLang(T.langName[roomLang(room)])}</span>
        </div>
      )}
      {/* Duelo achado na busca e o rival saiu do jogo na vez dele: em vez de só "ele tem até 48 h",
      a saída para jogar agora (a partida fica em Minhas partidas). Teste da PlaytestCloud, 24/12. */}
      {botWhileWait && (
        <div className="online-banner" role="note">
          <span>{T.botWhileWait(rivalProfile(rival).name)}</span>
          <button
            type="button"
            onClick={() => {
              track("online_bot_while_wait", {});
              navigate(BOT_ROUTE);
            }}
          >
            {T.botWhileWaitButton}
          </button>
        </div>
      )}
      {/* Recompensa do convite e resultado da aposta flutuam no topo e somem sozinhos. */}
      <MatchToasts>
        {inviteEarned > 0 && (
          <MatchToast tone="win">
            <CoinIcon size={20} /> {T.inviteRewarded(inviteEarned)}
          </MatchToast>
        )}
        {betResult !== null && (
          <MatchToast
            tone={betResult > 0 ? "win" : betResult === 0 ? "neutral" : "lose"}
          >
            <CoinIcon size={20} />{" "}
            {betResult > 0
              ? T.betWon(betResult)
              : betResult === 0
                ? T.betDraw
                : T.betLost(-betResult)}
          </MatchToast>
        )}
      </MatchToasts>
      <Duel
        setup={{
          daily: false,
          casual: true,
          tower: undefined,
          towerLoading: false,
          date: today(),
          puzzle,
          backTo: "/online",
          theme: undefined,
          temaIA: undefined,
          botLevel: "medio",
          engine,
          // Duelo ao vivo não tem tutorial.
          guidedWord: undefined,
          sessionKey,
          // A tela guarda as letras ainda não confirmadas; sem nada salvo, vale o servidor.
          session: stored?.puzzleId === puzzle.id ? stored : view,
        }}
        online={{
          rival: rivalProfile(rival),
          rivalFrame: isFrameId(rival?.frame) ? rival.frame : undefined,
          rivalPlus: rival?.plus === true,
          chat: rival
            ? {
                mine: chat[uid],
                // Quem foi bloqueado no meio da partida segue nela, sem as mensagens.
                theirs: isBlocked(player, rival.uid)
                  ? undefined
                  : chat[rival.uid],
                rival: { uid: rival.uid, name: rivalProfile(rival).name },
                say,
              }
            : undefined,
          incoming: view,
          onTurn: send,
          source: roomSource(room),
          turnSeconds: room.rules?.turnSeconds,
          rivalOnline,
          // Por turnos: na vez do amigo, quanto tempo ele ainda tem (e que dá para sair do app).
          // Com o amigo online, ele está jogando agora: nada de "pode sair do jogo".
          notice:
            room.status === "playing" && turnUid(room) !== uid && !rivalOnline
              ? T.theirTurn(rivalProfile(rival).name, hoursLeft(room) ?? 48)
              : undefined,
        }}
      />
    </>
  );
}

/**
 * "Procurar oponente": entra na sala pública mais antiga do idioma (a da procura ao vivo ou, sem
 * nenhuma, a de quem pediu aviso) ou abre uma e espera. Sem ninguém em `searchWait()` (de 8 a 12 s,
 * contados do início, mesmo sem rede): no 1º duelo, a partida segue contra o rival do jogo com cara
 * de jogador (ver game/matchmaking); depois, o jogador escolhe entre deixar a sala aberta ("me
 * avise quando alguém entrar": ela vai para `lobbyWait` e para "Minhas partidas") e jogar contra o
 * computador. Sair da tela (Cancelar ou voltar) tira a sala da lista e a apaga.
 */
export function OnlineSearch() {
  const navigate = useNavigate();
  const update = usePlayer((s) => s.update);
  /**
   * Veio do banner "Duelo contra pessoas" (`?pessoas=1`): o rival do jogo nunca entra sozinho com
   * cara de gente. Sem ninguém na espera, a partida fica aberta para uma pessoa e o computador só
   * joga se o jogador pedir, com o nome "Computador" (Clarity/dono, 16/12/2026).
   */
  const [params] = useSearchParams();
  const people = params.get("pessoas") === "1";
  /** Escolheu "Jogar contra o computador" na tela dos avisos: começa direto, sem procurar pessoas. */
  const computer = params.get("computador") === "1";
  const [found, setFound] = useState<OnlineSeat | null>(null);
  /**
   * Ninguém chegou na espera: as duas saídas (deixar a sala aberta ou jogar contra o computador).
   * `offline`: sem sala no servidor, só dá para jogar contra o computador.
   */
  const [choice, setChoice] = useState<{
    wait: () => void;
    bot: () => void;
    offline?: boolean;
  } | null>(null);
  useEffect(() => {
    let alive = true;
    // 1º duelo da vida: sem escolha, o rival do jogo entra no fim da espera (quem acabou de instalar
    // quer jogar agora).
    const veteran = (() => {
      const p = usePlayer.getState().player;
      return (
        Object.keys(p.botRooms ?? {}).length > 0 ||
        (p.onlineMatches?.length ?? 0) > 0
      );
    })();
    let myUid: string | undefined;
    const timers: number[] = [];
    let stopRoom = () => {};
    /** Sala aberta por esta procura e ainda sem ninguém (é apagada se a procura parar). */
    let mine: string | undefined;
    let backend: OnlineBackend | undefined;
    const clang = serverLang();
    const started = Date.now();
    const waited = () => Math.round((Date.now() - started) / 1000);
    const stop = () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
      stopRoom();
    };
    /** `force`: segue mesmo depois de `stop()` (o computador começa depois de a sala ir para a espera). */
    const go = (
      code: string,
      rival: OnlineSeat,
      how: string,
      force = false,
    ) => {
      if (!alive && !force) return;
      mine = undefined;
      stop();
      track("online_search_matched", { how, wait_s: waited() });
      setFound(rival);
      window.setTimeout(
        () => navigate(`/online/${code}`, { replace: true }),
        FOUND_MS,
      );
    };
    /** Entra na sala pública mais antiga (antes de `before`); devolve a sala ou null. */
    const tryJoin = async (
      b: OnlineBackend,
      uid: string,
      before?: number,
      /** A lista de quem pediu aviso (salas abertas há até 24 h), em vez da procura ao vivo. */
      wait = false,
    ) => {
      const fresh = wait ? LOBBY_WAIT_MS : LOBBY_FRESH_MS;
      let entries = notBlocked(await b.lobby(clang, wait));
      for (const e of staleEntries(entries, Date.now(), fresh))
        void b.unlist(clang, e.code, wait).catch(() => {});
      const me = usePlayer.getState().player;
      for (;;) {
        const entry = pickEntry(entries, uid, Date.now(), before, fresh);
        if (!entry || !alive) return null;
        entries = entries.filter((e) => e.code !== entry.code);
        await b.unlist(clang, entry.code, wait).catch(() => {});
        // Só entra em sala do mesmo idioma (as pistas são no idioma de quem criou).
        const found = await b.peek(entry.code).catch(() => null);
        if (!found || roomLang(found) !== clang) continue;
        const r = await b.join(entry.code, seatOf(uid, me)).catch((e) => {
          // O banco recusa a sala de quem bloqueou este jogador: segue para a próxima.
          if (/permission/i.test(String((e as Error)?.message ?? e)))
            return null;
          throw e;
        });
        if (r?.ok && r.room.host.uid !== uid && r.room.status === "playing")
          return r.room;
      }
    };
    /**
     * Ninguém chegou: a partida contra o rival do jogo, guardada no aparelho. Pelo banner de pessoas
     * ele aparece como "Computador" (o jogador escolheu jogar contra ele).
     */
    const startBot = (force = false) => {
      if (!alive && !force) return;
      const me = usePlayer.getState().player;
      const puzzle = pickOnlinePuzzle(SURPRISE_THEME, Math.random, MATCH_BOARD);
      const code = newCode();
      const seat = fakeSeat(clang, me);
      const rival =
        people || computer ? { ...seat, name: T.computerName } : seat;
      const room: BotRoom = {
        grid: puzzle,
        lang: clang,
        rival,
        rules: MATCH_RULES,
        createdAt: Date.now(),
      };
      update((p) => {
        const botRooms = { ...p.botRooms, [code]: room };
        const sessions = { ...p.sessions };
        for (const old of oldBotRooms(botRooms)) {
          delete botRooms[old];
          delete sessions[sessionKeyOf(old)];
        }
        sessions[sessionKeyOf(code)] = startOnline(
          puzzle.id,
          `${code}:${Date.now()}`,
          puzzle,
        );
        return { ...p, botRooms, sessions };
      });
      go(code, rival, "bot", force);
    };
    /** Desiste de esperar: tira a sala da lista e a apaga, a menos que alguém tenha acabado de entrar. */
    const giveUp = async (b: OnlineBackend, code: string) => {
      await b.unlist(clang, code).catch(() => {});
      return b.withdraw(code);
    };
    if (computer) {
      track("online_bot_direct", { lang: clang });
      startBot();
      return () => stop();
    }
    track("online_search_start", { lang: clang });
    // A partida que sair da busca é por turnos: pede a permissão de avisos se ainda não foi dada.
    void enableDuelPush({ ask: true, from: "busca" }).catch(() => {});
    if (!usePlayer.getState().player.onlineSearched)
      update((p) => ({ ...p, onlineSearched: true }));
    /** Jogar contra o rival do jogo: apaga a própria sala (se ninguém entrou nela) e começa. */
    const playBot = async () => {
      if (!alive) return;
      const code = mine;
      if (code && backend) {
        // Apagar a sala também pode ficar sem resposta: depois de GIVE_UP_MS, o rival entra assim mesmo.
        const withdrawn = await Promise.race([
          giveUp(backend, code).catch(() => true),
          new Promise<boolean>((ok) =>
            window.setTimeout(() => ok(true), GIVE_UP_MS),
          ),
        ]);
        // Alguém entrou na sala neste instante: a partida é com essa pessoa (o `watch` leva até ela).
        if (!withdrawn || !alive) return;
      }
      mine = undefined;
      startBot();
    };
    /**
     * A sala que o jogador já deixou esperando na lista de espera longa (a mais antiga ainda aberta),
     * para não abrir outra a cada procura (15/12/2026: um jogador ficou com 5 salas em 2 minutos).
     * Entradas cuja sala já começou, acabou ou sumiu saem da lista.
     */
    const ownWaiting = async (b: OnlineBackend, uid: string) => {
      const listed = (await b.lobby(clang, true))
        .filter(
          (e) => e.uid === uid && Date.now() - e.createdAt < LOBBY_WAIT_MS,
        )
        .sort((x, y) => x.createdAt - y.createdAt);
      for (const e of listed) {
        const room = await b.peek(e.code).catch(() => null);
        if (room?.status === "waiting" && !room.guest && room.host.uid === uid)
          return e.code;
        void b.unlist(clang, e.code, true).catch(() => {});
      }
      return undefined;
    };
    /** "Me avise quando alguém entrar": a sala vai para a lista de espera longa e para "Minhas partidas". */
    const waitForSomeone = async (thenBot = false) => {
      const code = mine;
      const b = backend;
      if (!alive) return;
      if (!code || !b || !myUid) return void playBot();
      /** Depois de deixar a sala na espera: "Minhas partidas" ou, a pedido, o computador enquanto isso. */
      const after = () =>
        thenBot ? startBot(true) : navigate("/online", { replace: true });
      // Já tem uma sala esperando alguém: apaga a nova e segue com a que já está na lista.
      const kept = await ownWaiting(b, myUid).catch(() => undefined);
      if (!alive || mine !== code) return;
      if (kept) {
        // Alguém entrou na sala nova neste instante: a partida é com essa pessoa (o `watch` leva até ela).
        if (!(await giveUp(b, code).catch(() => true))) return;
        mine = undefined;
        stop();
        track("online_wait_chosen", {
          wait_s: waited(),
          lang: clang,
          reused: 1,
        });
        update((p) => withMatch(p, kept));
        void enableDuelPush({ ask: true }).catch(() => {});
        return after();
      }
      mine = undefined;
      stop();
      track("online_wait_chosen", {
        wait_s: waited(),
        lang: clang,
        ...(people && { people: 1, bot: thenBot ? 1 : 0 }),
      });
      await b.unlist(clang, code).catch(() => {});
      await b
        .list(clang, { code, uid: myUid, createdAt: Date.now() }, true)
        .catch(() => {});
      update((p) => withMatch(p, code));
      void enableDuelPush({ ask: true }).catch(() => {});
      after();
    };
    // Ninguém de verdade na espera sorteada (8 a 12 s). Conta desde o toque em procurar, e não
    // depois de a sala ficar pronta: sem rede, o login, o lobby ou a criação da sala podem nunca
    // responder, e a procura ficava girando para sempre (Clarity, 12/2026).
    timers.push(
      window.setTimeout(() => {
        if (!alive) return;
        // Banner de pessoas: sempre a escolha (sem sala no servidor, só o computador, avisado).
        if (people) {
          track("online_search_choice", { lang: clang, people: 1 });
          return void setChoice({
            offline: !mine,
            wait: () => void waitForSomeone(),
            bot: () => {
              track("online_bot_chosen", { wait_s: waited(), people: 1 });
              void (mine ? waitForSomeone(true) : playBot());
            },
          });
        }
        // Sem sala no servidor (sem rede) ou no 1º duelo: o rival do jogo entra sozinho.
        if (!veteran || !mine) return void playBot();
        track("online_search_choice", { lang: clang });
        setChoice({
          wait: () => void waitForSomeone(),
          bot: () => {
            track("online_bot_chosen", { wait_s: waited() });
            void playBot();
          },
        });
      }, searchWait()),
    );
    void (async () => {
      try {
        const b = (backend = await onlineBackend());
        const uid = (myUid = await b.uid());
        let joined = await tryJoin(b, uid);
        let how = "joined";
        // Ninguém na procura ao vivo: entra na sala de quem pediu aviso (ela recebe "entrou no seu duelo").
        if (!joined && alive) {
          // Falha nessa lista (regra ainda não publicada, sem rede) não derruba a procura.
          joined = await tryJoin(b, uid, undefined, true).catch(() => null);
          how = "waited";
        }
        // Saiu da tela enquanto entrava: não deixa o outro esperando numa sala que não vai abrir.
        if (joined && !alive)
          return void b.abandon(joined.code, uid).catch(() => {});
        if (joined) return go(joined.code, joined.host, how);
        if (!alive) return;
        // Ninguém esperando: abre a sala pública e espera.
        const me = usePlayer.getState().player;
        const puzzle = pickOnlinePuzzle(
          SURPRISE_THEME,
          Math.random,
          MATCH_BOARD,
        );
        let code = "";
        let createdAt = 0;
        for (let attempt = 0; attempt < 5 && !code; attempt++) {
          const fresh = newCode();
          const room: OnlineRoom = {
            code: fresh,
            puzzleId: puzzle.id,
            grid: puzzle,
            lang: clang,
            host: seatOf(uid, me),
            status: "waiting",
            rev: 0,
            rules: MATCH_RULES,
            source: "busca",
            state: startOnline(puzzle.id, `${fresh}:${Date.now()}`, puzzle),
          };
          if (await b.create(room)) {
            code = fresh;
            createdAt = Date.now();
          }
        }
        if (!code) throw new Error("sem código");
        mine = code;
        if (!alive) return void giveUp(b, code).catch(() => {});
        await b.list(clang, { code, uid, createdAt });
        // O rival do jogo entrou enquanto a sala ia para a lista: ela já foi apagada, tira da lista.
        if (!alive) return void b.unlist(clang, code).catch(() => {});
        update((p) => {
          const sessions = { ...p.sessions };
          delete sessions[sessionKeyOf(code)];
          return { ...p, sessions };
        });
        stopRoom = b.watch(code, (room) => {
          if (room?.status === "playing" && room.guest) {
            void b.unlist(clang, code).catch(() => {});
            go(code, room.guest, "hosted");
          }
        });
        // Outra pessoa abriu sala antes (os dois procuraram ao mesmo tempo): vai para a dela.
        const poll = () =>
          timers.push(
            window.setTimeout(async () => {
              if (!alive) return;
              try {
                const older = notBlocked(await b.lobby(clang));
                if (alive && pickEntry(older, uid, Date.now(), createdAt)) {
                  if (!(await giveUp(b, code))) return; // alguém entrou na minha
                  mine = undefined;
                  const room = await tryJoin(b, uid, createdAt);
                  if (room && !alive)
                    return void b.abandon(room.code, uid).catch(() => {});
                  if (room) return go(room.code, room.host, "joined");
                  // Pelo banner de pessoas, o computador não entra sozinho.
                  if (people)
                    return void setChoice({
                      offline: true,
                      wait: () => {},
                      bot: () => startBot(),
                    });
                  return startBot();
                }
              } catch {
                // Falhou a conferência: segue esperando na própria sala.
              }
              poll();
            }, SEARCH_POLL_MS),
          );
        poll();
      } catch (e) {
        // Sem servidor (sem rede, login ou verificação recusada): a procura segue e o rival do jogo
        // entra no fim da espera; a partida contra ele fica só no aparelho.
        if (alive)
          track("online_search_error", {
            error: String((e as Error)?.message ?? e).slice(0, 90),
          });
      }
    })();
    return () => {
      const left = mine;
      stop();
      if (left && backend) {
        track("online_search_cancel", { wait_s: waited() });
        void backend.unlist(clang, left).catch(() => {});
        void backend.withdraw(left).catch(() => {});
      }
    };
  }, [navigate, update, people, computer]);
  const player = usePlayer((s) => s.player);
  // Tempo de espera no relógio (para de contar quando o oponente aparece).
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    if (found || choice) return;
    const t = window.setInterval(() => setWaited((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [found, choice]);
  const clock = `${String(Math.floor(waited / 60)).padStart(2, "0")}:${String(waited % 60).padStart(2, "0")}`;
  // Rostos que giram em volta do "?" enquanto procura (referência: procurar-oponente-chatgpt.png).
  const orbit = useMemo(
    () => PLAYER_AVATARS.filter((a) => a.id !== player.avatar).slice(0, 6),
    [player.avatar],
  );
  return (
    <div
      className={`page-heading online-state online-search ${found ? "is-found" : "is-searching"}`}
    >
      <span className="eyebrow">{T.eyebrow}</span>
      <h1>
        {found
          ? T.found
          : choice
            ? people && !choice.offline
              ? T.peopleOpenTitle
              : T.nobodyOnline
            : T.searching}
      </h1>
      <div className="online-versus search-versus" aria-hidden="true">
        <span>
          <FramedAvatar
            opponent={avatarOf(player.avatar)}
            size={84}
            frame={currentFrame(player)}
            plus={isPlus(player)}
          />
          <b {...CLARITY_MASK}>{player.name.trim() || T.you}</b>
        </span>
        <i>VS</i>
        <span className={found ? "found" : "searching"}>
          {found ? (
            <FramedAvatar
              opponent={avatarOf(found.avatar)}
              size={84}
              frame={isFrameId(found.frame) ? found.frame : undefined}
              plus={found.plus === true}
            />
          ) : (
            <span className="search-radar">
              <span className="search-orbit">
                {orbit.map((a, i) => (
                  <span
                    key={a.id}
                    className="search-orbit-face"
                    style={{ "--i": i, "--n": orbit.length } as CSSProperties}
                  >
                    <OpponentAvatar opponent={a} size={30} />
                  </span>
                ))}
              </span>
              <em>?</em>
            </span>
          )}
          <b>{found ? found.name : "…"}</b>
        </span>
      </div>
      {found ? (
        <p className="search-ribbon">{T.getReady}</p>
      ) : choice && people ? (
        <div className="search-choice">
          <p role="status">
            {choice.offline ? T.peopleOffline : T.peopleOpenText}
          </p>
          {!choice.offline && (
            <button
              type="button"
              className="button primary"
              onClick={choice.wait}
            >
              <Bell size={18} aria-hidden="true" /> {T.peopleOpenOk}
            </button>
          )}
          <button
            type="button"
            className="button online-ghost"
            onClick={choice.bot}
          >
            <Bot size={18} aria-hidden="true" />{" "}
            {choice.offline ? T.playComputer : T.peopleMeanwhileBot}
          </button>
        </div>
      ) : choice ? (
        <div className="search-choice">
          <p role="status">{T.nobodyOnlineText}</p>
          <button
            type="button"
            className="button primary"
            onClick={choice.wait}
          >
            <Bell size={18} aria-hidden="true" /> {T.notifyWhenJoins}
          </button>
          <button
            type="button"
            className="button online-ghost"
            onClick={choice.bot}
          >
            <Bot size={18} aria-hidden="true" /> {T.playComputer}
          </button>
        </div>
      ) : (
        <>
          <p className="search-clock">
            <Timer size={20} aria-hidden="true" /> {T.waitTime}{" "}
            <b role="timer">{clock}</b>
          </p>
          <p role="status">
            {people ? T.peopleSearchingText : T.searchingText}
          </p>
        </>
      )}
      {!found && (
        <Link className="button online-ghost" to="/online">
          <X size={18} aria-hidden="true" /> {T.cancel}
        </Link>
      )}
    </div>
  );
}

/** Partida da procura contra o rival do jogo, na tela do duelo ao vivo. */
function BotMatch({ code, room }: { code: string; room: BotRoom }) {
  const { player, update } = usePlayer();
  const puzzle = room.grid;
  const engine = useMemo(() => new PuzzleEngine(puzzle), [puzzle]);
  const sessionKey = sessionKeyOf(code);
  const session = player.sessions[sessionKey];
  const rival = rivalProfile(room.rival);
  const live = !!session && !engine.complete(session);
  // Em andamento fica marcada como as do servidor (o aviso no topo oferece voltar a ela).
  useEffect(() => {
    const active = usePlayer.getState().player.activeOnline;
    if (live && active !== code) update((p) => ({ ...p, activeOnline: code }));
    if (!live && active === code)
      update((p) => ({ ...p, activeOnline: undefined }));
  }, [live, code, update]);
  if (!session)
    return (
      <div className="page-heading online-state">
        <span className="eyebrow">{T.eyebrow}</span>
        <h1>{T.notFound}</h1>
        <p>{T.notFoundText}</p>
        <Link className="button online-ghost" to="/online">
          <ArrowLeft size={18} aria-hidden="true" /> {T.back}
        </Link>
      </div>
    );
  return (
    <>
      {room.lang !== serverLang() && (
        <div className="online-banner" role="note">
          <span>{T.otherLang(T.langName[room.lang])}</span>
        </div>
      )}
      <Duel
        setup={{
          daily: false,
          casual: true,
          tower: undefined,
          towerLoading: false,
          date: today(),
          puzzle,
          backTo: "/online",
          theme: undefined,
          temaIA: undefined,
          botLevel: session.versus.level,
          engine,
          guidedWord: undefined,
          sessionKey,
          session,
        }}
        online={{
          rival,
          bot: true,
          source: "busca",
          onTurn: () => {},
          turnSeconds: room.rules.turnSeconds,
          leaveWarning: live
            ? T.leaveWarning(code, RIVAL_OFFLINE_MS / 60_000, rival.name)
            : undefined,
        }}
      />
    </>
  );
}

/**
 * Antes do duelo ao vivo, quem ainda está com o nome e o avatar padrão escolhe os dois: é assim que
 * o amigo o vê na partida. Fica na frente da sala (antes de entrar nela) e da criação da partida.
 */
export function OnlineProfileGate({
  joining,
  children,
}: {
  /** Entrando na sala de um amigo (o botão diz "Entrar no duelo"). */
  joining: boolean;
  children: ReactNode;
}) {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const [done, setDone] = useState(() => !needsProfile(player));
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(() => avatarOf(player.avatar).id);
  // Largo compacto: título dentro do cartão e prévia grande do avatar à esquerda (sem rolar). No largo
  // grande, o mesmo cartão largo com a prévia, e o título no modelo das outras telas, por cima.
  const compact = useCompactWeb();
  const split = useSideNavWeb();
  if (done) return <>{children}</>;
  const clean = name.trim().replace(/\s+/g, " ");
  const valid = clean.length >= NAME_MIN;
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    update((p) => ({ ...p, name: clean, avatar, profileSet: true }));
    track("online_profile_set", { avatar, joining });
    setDone(true);
  };
  const heading = (
    <div className={compact ? "online-profile-head" : "page-heading"}>
      <span className="eyebrow">{T.eyebrow}</span>
      <h1>{T.whoPlays}</h1>
    </div>
  );
  return (
    <>
      {!compact && heading}
      <form
        className={`online-card online-profile ${split ? "online-profile-split" : ""}`}
        aria-label={T.profileAria}
        onSubmit={save}
      >
        {compact && heading}
        <p className="online-hint">{T.profileHint}</p>
        {split && (
          <div className="online-profile-preview" aria-hidden="true">
            <OpponentAvatar opponent={avatarOf(avatar)} size={150} />
            <strong>{clean || avatarOf(avatar).name}</strong>
          </div>
        )}
        <span className="profile-dialog-label">{T.chooseAvatar}</span>
        <ul className="avatar-picker" aria-label={T.avatars}>
          {pickableAvatars(player).map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className={a.id === avatar ? "selected" : ""}
                aria-pressed={a.id === avatar}
                aria-label={a.name}
                onClick={() => setAvatar(a.id)}
              >
                <OpponentAvatar opponent={a} size={52} />
                <small>{a.name}</small>
              </button>
            </li>
          ))}
        </ul>
        <label className="profile-dialog-name">
          {T.yourName}
          <input
            {...CLARITY_MASK}
            value={name}
            maxLength={NAME_MAX}
            placeholder={T.namePlaceholder}
            autoComplete="nickname"
            enterKeyHint="go"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button type="submit" className="button primary" disabled={!valid}>
          {joining ? T.joinDuel : T.continue}{" "}
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </form>
    </>
  );
}
/** Rotas do duelo ao vivo com o pedido de nome e avatar na frente. */
export function OnlineMatchRoute() {
  return (
    <BuilderRoomRedirect>
      <OnlineProfileGate joining>
        <OnlineMatch />
      </OnlineProfileGate>
    </BuilderRoomRedirect>
  );
}
/**
 * Sala do Construtor aberta por um link antigo (/online/<código>: lista, push, desafio): vai para a
 * tela do Construtor. Sem o módulo ligado, segue o fluxo de sempre.
 */
function BuilderRoomRedirect({ children }: { children: React.ReactNode }) {
  const { code = "" } = useParams();
  const [mode, setMode] = useState<string | null | undefined>(
    builderEnabled() ? undefined : null,
  );
  useEffect(() => {
    if (mode !== undefined) return;
    let alive = true;
    // Sem rede o login pode não responder: depois de 4 s segue como sala clássica.
    const timer = setTimeout(() => alive && setMode(null), 4000);
    void roomMode(code)
      .then((m) => alive && setMode(m))
      .catch(() => alive && setMode(null));
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [code, mode]);
  if (mode === undefined) return null;
  if (mode === "builder")
    return <Navigate to={`/construtor/online/${code}`} replace />;
  return <>{children}</>;
}
/** Rota de jogar contra o computador, para quem não ligou os avisos. */
const BOT_ROUTE = "/online/procurar?computador=1";
export function OnlineSearchRoute() {
  const [params] = useSearchParams();
  const search = (
    <OnlineProfileGate joining={false}>
      <OnlineSearch />
    </OnlineProfileGate>
  );
  // Contra o computador não precisa de aviso (o nome continua: a partida também pede).
  if (params.get("computador") === "1") return search;
  return (
    <DuelPushRoute from="busca" bot={BOT_ROUTE} exemptFirst>
      {search}
    </DuelPushRoute>
  );
}
export function OnlineSetupRoute() {
  return (
    <DuelPushRoute from="criar" bot={BOT_ROUTE}>
      <OnlineProfileGate joining={false}>
        <OnlineSetup />
      </OnlineProfileGate>
    </DuelPushRoute>
  );
}
