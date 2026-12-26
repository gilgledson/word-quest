import { coinSource, type CoinSource } from "../services/coinFlow";
import {
  DuelBalloons,
  DuelChatButton,
  type DuelChatProps,
} from "./puzzle/DuelChat";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { currentFrame, type FrameId } from "../game/frames";
import {
  BOARD_FRAME_INSET,
  BOARD_FRAME_OVERHANG,
  boardArt,
  boardInPlay,
} from "../game/boards";
import { createPortal } from "react-dom";
import { useLetterDrag } from "../hooks/useLetterDrag";
import { TileFlights, useTileFlights } from "../hooks/useTileFlights";
import { useFitGrid } from "../hooks/useFitGrid";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import {
  adventureWorld,
  levelGrid,
  levels,
  maps,
  mapOf,
  today,
  variantCount,
  worldLevels,
} from "../data/catalog";
import {
  PuzzleEngine,
  PuzzleValidator,
  type PuzzleWord,
  duelCoins,
  hintCost,
  duelStars,
  easyDuel,
  economy,
  normalize,
  positions,
  roundOf,
  swapPrice,
  type Session,
} from "../game/crossword-engine";
import { OPPONENT_LEVELS, opponentTurn } from "../game/opponent";
import { useGamePaused } from "../services/gamePause";
import { humanThinkMs } from "../game/matchmaking";
import type { MatchSource } from "../game/online";
import { usePlayer } from "../stores/player";
import { isPlus, quoteHint } from "../game/premium";
import { spendStarterHint, starterHintsLeft } from "../game/starterHints";
import { spendVideoHint } from "../game/rewarded";
import { useMatchRestart } from "../stores/matchRestart";
import {
  buyItem,
  itemCount,
  SHOP_ITEMS,
  spendItem,
  VOWELS,
  type ItemId,
} from "../game/shop";
import { ItemsDialog } from "./puzzle/ItemsDialog";
import { NoCoinsSheet } from "./puzzle/NoCoinsSheet";
import { askReviewIfGood } from "../services/review";
import {
  daysSinceFirstPlay,
  duelMode,
  reached,
  withMilestone,
  type Milestone,
} from "../game/funnel";
import {
  boardShareText,
  currentStreak,
  dailyShareText,
} from "../game/dailyShare";
import { isRankedSeed } from "../game/dailyRank";
import { DailyRankMatchNote, useDailyRankMatch } from "./DailyRank";
import { playSfx, type EffectName } from "../services/sound";
import { celebrate } from "../services/confetti";
import { buzz } from "../services/haptics";
import { VersusPanel } from "../components/VersusPanel";
import { useOpponentMood } from "../animations/hooks/useOpponentMood";
import { avatarOf } from "../game/avatars";
import {
  OPPONENT_BY_LEVEL,
  opponentById,
  opponentOfSession,
  shortName,
  type OpponentProfile,
} from "../game/opponents";
import { useAnimationPrefs } from "../animations/hooks/useAnimationPrefs";
import { useGameAnimations } from "../animations/hooks/useGameAnimations";
import { FxLayer } from "../animations/components/FxLayer";
import { TurnThinkingEffect } from "../animations/components/TurnThinkingEffect";
import { measureElement } from "../animations/utils/animationGeometry";
import { useDuelSetup } from "./puzzle/useDuelSetup";
import { Board } from "./puzzle/Board";
import { ScoreFloats } from "./puzzle/ScoreFloats";
import { SwapDialog } from "./puzzle/SwapDialog";
import { TurnControls } from "./puzzle/TurnControls";
import { ClueList } from "./puzzle/ClueList";
import { useCompactWeb, useWideWeb } from "../hooks/useWideWeb";
import { JokerTour, TipTour, type TipId } from "./puzzle/GameTour";
import { summaryText, type MoveSummary } from "./puzzle/messages";
import { MoveSummaryChips } from "./puzzle/MoveSummaryChips";
import { TutorialTip } from "./puzzle/TutorialTip";
import { ResultSheet } from "./puzzle/ResultSheet";
import { TemaIANota } from "./puzzle/TemaIANota";
import { TutorialCoach } from "./puzzle/TutorialCoach";
import {
  inputSummary,
  NO_INPUT,
  pointerKind,
  type InputVia,
} from "./puzzle/inputMethod";
import {
  AssistantOffSheet,
  AssistantToggle,
  reportAssistant,
} from "./puzzle/AssistantToggle";
import { guided, guideUsable, tutorialPick } from "./puzzle/tutorialPick";
import { settleSession } from "./puzzle/settleSession";
import { noteBookWords, resetBookSession } from "./book/bookSession";
import { trackBookPlay } from "./book/bookTrack";
import { BookResult } from "./book/BookEntry";
import { ReminderNudge } from "./puzzle/ReminderNudge";
import { BookMatchButton, flyBookWords } from "./book/BookMatchButton";
import { bookKey } from "../game/book";
import { bookCatalog } from "../game/bookCatalog";
import { bookEnabled } from "../services/featureFlags";
import { freeWordParams, type FreeWordAttempt } from "./puzzle/freeWord";
import { useStuckHelp, type StuckStep } from "./puzzle/useStuckHelp";
import {
  ASSIST_PROGRESS,
  ASSIST_STEP_NAMES,
  ASSIST_TURN_MARGIN_MS,
  assistanceFor,
  assistantPhase,
  FREE_GUIDE_IDLE_MS,
  nextAssistProgress,
  resolveAssistance,
  type AssistMode,
} from "./puzzle/assistanceConfig";
import {
  useAssistSuggestion,
  type LiveSuggestion,
} from "./puzzle/useAssistSuggestion";
import { AssistanceOverlay } from "./puzzle/AssistanceOverlay";
import {
  masteryControl,
  useMasteryTracker,
  wordAccepted,
} from "./puzzle/useMasteryTracker";
import { doubleableCoins } from "../game/rewarded";
import { track } from "../services/telemetry";
import { clarityEvent } from "../services/clarity";
import { enterMatch, finishMatch } from "../services/exitTracking";
import { clarityScreen } from "../services/clarity";
import { noteDuelEnd, playAdBreakIfDue } from "../services/interstitialAds";
import {
  EARLY_START_DELAY_MS,
  startMediationEarly,
} from "../services/mediation";
import { noteStreakPlay } from "../services/streak";
import { achievedIds, achievementStatus } from "../game/achievements";
import { useScoreFloats } from "./puzzle/useScoreFloats";
import { MT } from "../i18n/match";
import { contentLang } from "../i18n";
import { activeLayer } from "./puzzle/overlayGate";
import { towerT } from "../i18n/tower";
import { onlineAvailable } from "../services/online";
import {
  chestCoins,
  currentFloor,
  floorSpec,
  towerId,
  towerOpponent,
} from "../game/tower";
import { stageRect } from "../web/stage";
/** Duração do relógio opcional do turno do jogador. */
const TURN_SECONDS = 25;
/** Até esta fase da campanha, a vitória convida para o duelo online (quem ainda não chamou amigo). */
const INVITE_UNTIL_LEVEL = 3;
/** Última fase da Aventura em que a vitória convida para o duelo online (`duelPush`). */
const DUEL_PUSH_UNTIL = 8;
/** Intervalo entre as letras que o rival coloca na grade. */
const BOT_LETTER_MS = 260;
const hintMessage = () => MT.hint;
/** Avisos de rotina: o painel mostra o progresso da palavra no lugar deles (continuam lidos pelo leitor de tela). */
const isRoutineHint = (m: string) =>
  m === MT.hint ||
  m.startsWith(MT.confirmPrefix) ||
  m === MT.letterBack ||
  m.startsWith(MT.letterSwappedPrefix);
/** Quanto tempo um aviso de resultado (pontos, erro, rival) fica visível antes de voltar ao progresso. */
const FEEDBACK_MS = 4500;
/** Com o erro do jogador e a jogada do rival juntos há mais para ler. */
const FEEDBACK_BOTH_MS = 6500;
/** Sobra (px) que liga o modo de letras e botões maiores, e a que o desliga. */
const ROOMY_ON = 90;
const ROOMY_OFF = 12;
interface LastBotMove {
  cells: string[];
  gained: number;
  total: number;
  passed: boolean;
}
/** Frase completa da última vez do rival (aviso e leitor de tela). */
const lastBotText = (name: string, m: LastBotMove) =>
  m.passed
    ? MT.lastBotPassed(name)
    : m.gained
      ? MT.lastBotGained(name, m.gained, m.total)
      : MT.lastBotMissed(name);
/** Rótulo curto do chip da última jogada. */
const lastBotChip = (m: LastBotMove) =>
  m.passed
    ? MT.chipPassed
    : m.gained
      ? MT.chipGained(m.gained, m.total)
      : MT.chipMissed;
/** Duelo ao vivo: o rival é outro jogador e as jogadas chegam do servidor. */
export interface OnlineDuel {
  rival: OpponentProfile;
  /** Estado mais recente da sala, já do ponto de vista deste jogador. */
  incoming?: Session;
  /**
   * Ninguém chegou na procura de oponente: quem joga do outro lado é o rival do jogo, aqui no
   * aparelho, com o tempo de jogada de uma pessoa. A tela é a do duelo ao vivo.
   */
  bot?: boolean;
  /** De onde veio a partida (busca ou código de amigo), para a medição. */
  source?: MatchSource;
  /** Envia ao servidor a vez que este jogador acabou de confirmar. */
  onTurn: (next: Session) => void;
  /** Aviso fixo sobre a conexão do amigo, quando há. */
  notice?: string;
  /** O amigo está sem conexão: o rosto dele no placar fica em cinza com o selo de wi-fi cortado. */
  rivalOffline?: boolean;
  /**
   * O amigo está com a partida aberta agora: bolinha verde no rosto dele no placar (cinza com
   * `false`; sem valor, sem bolinha).
   */
  rivalOnline?: boolean;
  /** Depois de um tempo sem conexão do amigo: tocar no rosto dele encerra e dá a vitória. */
  onClaimWin?: () => void;
  /** Pergunta antes de sair pela seta de voltar (partida em andamento). */
  leaveWarning?: string;
  /** Tempo máximo de cada jogada escolhido na sala (0 ou ausente = sem limite). */
  turnSeconds?: number;
  /** Moldura de perfil do amigo (o jogador vê a dele no placar). */
  rivalFrame?: FrameId;
  /** O amigo assina o WordQuest Plus (selo no rosto dele). */
  rivalPlus?: boolean;
  /** Mensagens rápidas (só entre pessoas): últimas de cada um e como mandar. */
  chat?: DuelChatProps;
}
/** O jogo é um confronto: o oponente vem da fase (ou do sorteio no casual e no diário). */
/** Fases da Aventura vencidas até as quais trocar letras sai de graça. */
export const FREE_SWAP_WINS = 3;

export function PuzzlePage() {
  return <Duel setup={useDuelSetup()} />;
}
export function Duel({
  setup,
  online,
}: {
  setup: ReturnType<typeof useDuelSetup>;
  online?: OnlineDuel;
}) {
  const { player, update } = usePlayer();
  // Web em tela larga: placar e ferramentas à esquerda, tabuleiro no meio, pistas e banco à direita.
  const wide = useWideWeb();
  // Web deitada baixa (800×450…907×510): três colunas, tabuleiro quadrado no meio (wide.css).
  const compactWeb = useCompactWeb();
  // Plus: a 1ª dica de cada partida sai grátis; no duelo fácil, o jogador novo tem 5 dicas de
  // boas-vindas (game/starterHints). Tudo numa cotação só (`quoteHint`).
  const plus = isPlus(player);
  const hintQuote = (s: Session, p: typeof player = player) =>
    quoteHint({
      baseCost: hintCost(s),
      hintsUsedInMatch: s.hints ?? 0,
      plus,
      easyDuel: easyDuel(s),
      online: !!online,
      starterLeft: starterHintsLeft(p),
      videoHints: p.videoHints ?? 0,
    });
  // Trava síncrona da Dica: dois toques no mesmo quadro não aplicam (nem cobram) duas vezes.
  const hintBusy = useRef(false);
  // Aviso de moedas que faltam para a dica; depois do vídeo, a dica é usada sozinha.
  const [noCoins, setNoCoins] = useState<{
    cost: number;
    /** Parâmetros dos eventos do aviso (fase, modo, preço e saldo no toque). */
    params: Record<string, string | number>;
  } | null>(null);
  const [hintAfterVideo, setHintAfterVideo] = useState(false);
  /** Partida (`sessionKey`) que já usou a dica grátis do aviso sem vídeo: 1 por partida. */
  const [freeHintKey, setFreeHintKey] = useState<string | null>(null);
  // A Dica é declarada mais abaixo (depois dos retornos antecipados): o efeito chama pela ref.
  const hintRef = useRef<(() => void) | null>(null);
  // O vídeo pagou as dicas: usa a que o jogador pediu.
  useEffect(() => {
    if (!hintAfterVideo) return;
    setHintAfterVideo(false);
    hintRef.current?.();
  }, [hintAfterVideo]);
  const sfx = (name: EffectName, count?: number) => {
    playSfx(player.sound, name, count);
    buzz(player.vibration, name);
  };
  const navigate = useNavigate();
  const {
    daily,
    casual,
    tower,
    towerLoading,
    date,
    puzzle,
    backTo,
    theme,
    temaIA,
    botLevel,
    engine,
    sessionKey,
    session,
    guidedWord,
  } = setup;
  // Tabuleiro da partida (game/boards): moldura, cores da grade e cenário. O comprado na loja vence;
  // sem ele, nas fases da Aventura, o do mundo da fase.
  const board = boardInPlay(
    player,
    online || daily || casual || tower ? undefined : adventureWorld(puzzle?.id),
  );
  const mode = duelMode({
    online: !!online,
    bot: online?.bot,
    daily,
    casual,
    tower: !!tower,
  });
  // Duelo ao vivo: de onde veio (Procurar oponente ou código de amigo).
  const sourceParam: Record<string, string> = online
    ? { match_source: online.source ?? "codigo" }
    : {};
  /** Marco do funil da primeira experiência: medido uma vez só por jogador (ver game/funnel). */
  const reach = (
    m: Milestone,
    params: Record<string, string | number | boolean> = {},
  ) => {
    if (reached(usePlayer.getState().player, m)) return;
    track(m, params);
    update((p) => withMilestone(p, m));
  };
  // Quem joga esta partida: o amigo (ao vivo) ou o personagem gravado na sessão.
  const rival = online?.rival ?? opponentOfSession(session?.versus);
  // No tutorial da fase 1 a partida começa na palavra guiada (o banco tem as letras dela). Numa
  // sessão antiga sem essas letras, vale o modelo anterior: uma palavra que o banco preenche.
  const [firstPick] = useState(() => {
    if (
      !puzzle ||
      !session ||
      player.tutorialDone ||
      daily ||
      casual ||
      puzzle.number !== 1
    )
      return undefined;
    const g = guidedWord && guided(guidedWord, session);
    if (g && guideUsable(g, session))
      return { wordId: g.wordId, cell: (g.next ?? g.cells[0]).key };
    return tutorialPick(puzzle, session);
  });
  const [selected, setSelected] = useState(
    () =>
      firstPick?.wordId ??
      puzzle?.words.find((w) => session && !PuzzleValidator.correct(w, session))
        ?.id ??
      "",
  );
  // Casa tocada na grade: a próxima peça entra nela (e não na primeira vazia da palavra).
  const [target, setTarget] = useState<string | null>(firstPick?.cell ?? null);
  const [message, setMessage] = useState(hintMessage);
  // Última jogada confirmada: enquanto o aviso for o resumo dela, o painel mostra etiquetas.
  const [moveSummary, setMoveSummary] = useState<MoveSummary | null>(null);
  const [feedback, setFeedback] = useState(false);
  // Letra digitada que não está no banco: aviso sobre o banco por um instante.
  const [missing, setMissing] = useState<{ letter: string; n: number }>();
  useEffect(() => {
    if (!missing) return;
    const id = window.setTimeout(() => setMissing(undefined), 1600);
    return () => window.clearTimeout(id);
  }, [missing]);
  // O jogador escolheu uma pista enquanto o rival joga (planejando a próxima jogada).
  const [chosenWhileWaiting, setChosenWhileWaiting] = useState(false);
  useEffect(() => {
    // Um aviso de rotina encerra o aviso de resultado na hora (não espera o tempo acabar).
    if (isRoutineHint(message)) {
      setFeedback(false);
      return;
    }
    setFeedback(true);
    const both = !!moveSummary?.rival && summaryText(moveSummary) === message;
    const t = window.setTimeout(
      () => setFeedback(false),
      both ? FEEDBACK_BOTH_MS : FEEDBACK_MS,
    );
    return () => window.clearTimeout(t);
  }, [message, moveSummary]);
  const [swapping, setSwapping] = useState<string[] | null>(null);
  // Com moldura, a grade encolhe para ela caber em volta (BOARD_FRAME_INSET de cada lado, menos o
  // pedaço que pode passar do cartão por cima da margem da tela).
  const grid = useFitGrid(
    puzzle?.cols ?? 8,
    puzzle?.rows ?? 10,
    "auto",
    board ? 2 + 2 * (BOARD_FRAME_INSET - BOARD_FRAME_OVERHANG) : 2,
    // Na tela larga e na web deitada baixa (três colunas) a grade fica quadrada: a sobra de altura
    // é do cenário.
    wide || compactWeb ? 1 : undefined,
  );
  // Sobra de altura em volta da grade vira letras e botões maiores. Liga com folga e só desliga
  // quando a sobra acaba, para não ficar ligando e desligando (aumentar os botões diminui a sobra).
  const [roomy, setRoomy] = useState(false);
  if (!roomy && grid.slack >= ROOMY_ON) setRoomy(true);
  else if (roomy && grid.slack < ROOMY_OFF) setRoomy(false);
  const drop = useRef<(tileId: string, cell: string | null) => boolean>(
    () => false,
  );
  const botStep = useRef<() => void>(() => {});
  const rivalMoved = useRef<(next: Session) => void>(() => {});
  const botTimers = useRef<number[]>([]);
  const expireTurn = useRef<() => void>(() => {});
  const [itemsOpen, setItemsOpen] = useState(false);
  const [botReveal, setBotReveal] = useState<Record<string, string> | null>(
    null,
  );
  // Resumo da última vez do rival: as casas dele ficam marcadas até o jogador confirmar a jogada.
  const [lastBot, setLastBot] = useState<LastBotMove | null>(null);
  useEffect(() => setLastBot(null), [sessionKey]);
  // Tocar no resumo faz as casas do rival piscarem de novo.
  const [botPing, setBotPing] = useState(false);
  // Fora do online: o rival errou/passou (o rosto balança) e o atalho para pular a jogada dele.
  const [rivalMiss, setRivalMiss] = useState(0);
  const botSkip = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!botPing) return;
    const t = window.setTimeout(() => setBotPing(false), 1300);
    return () => window.clearTimeout(t);
  }, [botPing]);
  const cardRef = useRef<HTMLDivElement>(null);
  const {
    floats,
    bursts,
    trails,
    flash,
    glow,
    popScore,
    popPenalty,
    popMultipliers,
  } = useScoreFloats(cardRef, player.animations);
  const tileFlights = useTileFlights(player.animations);
  const rectOf = (selector: string) =>
    document.querySelector(selector)?.getBoundingClientRect();
  const letterDrag = useLetterDrag((tileId, cell) =>
    drop.current(tileId, cell),
  );
  const prefs = useAnimationPrefs();
  const fx = useGameAnimations({
    engine,
    session,
    sessionKey,
    enabled: prefs.enabled,
    coins: player.coins,
  });
  const [fxHost, setFxHost] = useState<HTMLElement | null>(null);
  const [pulse, setPulse] = useState(0);
  const [resultOpen, setResultOpen] = useState(false);
  // Conquistas que já estavam completas ao abrir a partida: o resultado só anuncia as novas.
  const [achBase, setAchBase] = useState(() => ({
    key: sessionKey,
    ids: achievedIds(player),
  }));
  if (achBase.key !== sessionKey)
    setAchBase({ key: sessionKey, ids: achievedIds(player) });
  const botTurn =
    !!engine && session?.versus.turn === "ai" && !engine.complete(session);
  const reaction = useOpponentMood({
    engine,
    session,
    botTurn,
    enabled: prefs.enabled,
  });
  const playerMood = useOpponentMood({
    engine,
    session,
    botTurn,
    enabled: prefs.enabled,
    who: "p",
  });
  useEffect(() => {
    if (!botTurn) setChosenWhileWaiting(false);
  }, [botTurn]);
  const finished = !!engine && !!session && engine.complete(session);
  // Ranking do desafio diário: o começo da partida que vale vai ao servidor; ao terminar, os pontos.
  useDailyRankMatch({
    daily: daily && !online,
    date,
    sessionKey,
    seed: session?.versus?.seed,
    played: finished || !!session?.locked.length,
    complete: finished,
    score: session?.scores.p ?? 0,
    tick: session?.versus?.rngCount ?? 0,
  });
  const wasFinished = useRef(finished);
  // Vídeo premiado no fim do duelo: dobra as moedas que esta partida acabou de pagar (também no
  // duelo ao vivo). Não vale ao reabrir uma partida já concluída, numa revanche que não paga nem no
  // tutorial (ver `doubleableCoins`).
  const payState = useRef({ key: "", unpaid: false, tutorial: false });
  if (!finished && session) {
    if (payState.current.key !== sessionKey)
      payState.current = {
        key: sessionKey,
        unpaid: false,
        tutorial: !player.tutorialDone,
      };
    payState.current.unpaid = daily
      ? !player.daily.includes(date)
      : !(sessionKey in player.duels);
  }
  const [doubleCoins, setDoubleCoins] = useState(0);
  // Medição da Aventura fase a fase (como nos jogos de fase): início, fim e abandono, com o número
  // da fase e da tentativa. Casual, Diário e duelo ao vivo não entram.
  const campaign =
    !daily &&
    !casual &&
    !online &&
    !!puzzle &&
    // Fase bloqueada (a anterior ainda não foi vencida) não conta: o jogador nem jogou.
    (puzzle.number === 1 || !!player.stars[levels[puzzle.number - 2]?.id]);
  const levelOpened = useRef<number>(Date.now());
  const levelAttempt = useRef(0);
  useEffect(() => {
    levelOpened.current = Date.now();
    if (!campaign || !session || !puzzle || finished) return;
    const fresh = session.versus.rngCount === 0 && !session.history.length;
    levelAttempt.current =
      usePlayer.getState().player.levelAttempts?.[puzzle.id] ?? 0;
    if (!fresh) return;
    const attempt = levelAttempt.current + 1;
    levelAttempt.current = attempt;
    update((p) => ({
      ...p,
      levelAttempts: { ...p.levelAttempts, [puzzle.id]: attempt },
    }));
    track("level_start", {
      level_number: puzzle.number,
      level_id: puzzle.id,
      bot_level: session.versus.level,
      opponent: session.versus.opponent ?? "",
      rounds: session.versus.rounds ?? 0,
      attempt,
      tutorial: puzzle.number === 1 && !player.tutorialDone,
    });
    // Uma vez por partida aberta (a revanche começa outra com outra semente).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, session?.versus?.seed]);
  // Início de duelo em qualquer modo (a Aventura também tem o level_start acima). Fase bloqueada
  // não conta: o jogador nem jogou.
  const locked =
    !daily &&
    !casual &&
    !online &&
    !!puzzle &&
    puzzle.number > 1 &&
    !player.stars[levels[puzzle.number - 2]?.id];
  useEffect(() => {
    if (!session || !puzzle || finished || locked) return;
    if (session.versus.rngCount !== 0 || session.history.length) return;
    track("duel_start", {
      mode,
      ...sourceParam,
      size: `${puzzle.cols}x${puzzle.rows}`,
      bot_level: session.versus.level,
      opponent: session.versus.opponent ?? "",
      first: !reached(usePlayer.getState().player, "first_duel_end"),
    });
    // Começou outra partida depois de terminar o 1º duelo: o jogador quis jogar a segunda.
    if (reached(usePlayer.getState().player, "first_duel_end"))
      reach("second_duel_started", { mode });
    if (tower)
      track("tower_start", {
        floor: tower.floor,
        attempt: tower.attempt + 1,
        size: `${puzzle.cols}x${puzzle.rows}`,
        bot_level: session.versus.level,
        opponent: session.versus.opponent ?? "",
      });
    // Uma vez por partida aberta (a revanche começa outra com outra semente).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, session?.versus?.seed]);
  // Saiu do primeiro duelo sem terminar: onde parou (uma vez só por jogador).
  const firstQuit = useRef<Record<string, string | number> | null>(null);
  firstQuit.current =
    session && puzzle && !finished && !locked
      ? {
          mode,
          round: session.versus.rngCount,
          letters: session.locked.filter((k) => session.owners[k] === "p")
            .length,
          score_player: session.scores.p,
          score_rival: session.scores.ai,
          duration_s: Math.round((Date.now() - levelOpened.current) / 1000),
        }
      : null;
  useEffect(
    () => () => {
      const info = firstQuit.current;
      const p = usePlayer.getState().player;
      if (info && !reached(p, "first_duel_end")) reach("first_duel_quit", info);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessionKey],
  );
  const quit = useRef<Record<string, string | number> | null>(null);
  quit.current =
    campaign && session && puzzle && !finished
      ? {
          level_number: puzzle.number,
          level_id: puzzle.id,
          attempt: levelAttempt.current,
          round: session.versus.rngCount,
          score_player: session.scores.p,
          score_rival: session.scores.ai,
          duration_s: Math.round((Date.now() - levelOpened.current) / 1000),
        }
      : null;
  useEffect(
    () => () => {
      // Saiu da fase no meio da partida (voltar, outra tela ou fechar o app pela navegação).
      // O tempo é o da hora de sair (o do retrato é o do último render).
      if (quit.current)
        track("level_quit", {
          ...quit.current,
          duration_s: Math.round((Date.now() - levelOpened.current) / 1000),
        });
    },
    [sessionKey],
  );
  // Desistência em qualquer modo (services/exitTracking): retrato da partida na hora de sair, por
  // voltar/outra tela ou mandando o app para segundo plano.
  const abandonInfo = useRef<Record<string, string | number | boolean> | null>(
    null,
  );
  abandonInfo.current =
    session && puzzle && !finished
      ? {
          mode,
          ...(campaign ? { level_number: puzzle.number } : {}),
          round: session.versus.rngCount,
          letters: session.locked.filter((k) => session.owners[k] === "p")
            .length,
          score_player: session.scores.p,
          score_rival: session.scores.ai,
          losing: session.scores.p < session.scores.ai,
          tutorial: !reached(usePlayer.getState().player, "first_duel_end"),
        }
      : null;
  useEffect(() => {
    // O tempo é medido na hora de sair (o retrato acima é do último render).
    const leave = enterMatch(sessionKey, () =>
      abandonInfo.current
        ? {
            ...abandonInfo.current,
            duration_s: Math.round((Date.now() - levelOpened.current) / 1000),
          }
        : null,
    );
    return () => leave();
  }, [sessionKey]);
  useEffect(() => {
    if (finished) finishMatch(sessionKey);
  }, [finished, sessionKey]);
  // Duelo terminado nesta tela: ao sair do resultado (próxima fase, revanche, voltar ou outra tela),
  // é a hora do vídeo de tela cheia, se for o caso (ver services/interstitialAds).
  const leftResult = useRef(false);
  useEffect(
    () => () => {
      if (!leftResult.current) return;
      leftResult.current = false;
      void playAdBreakIfDue();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessionKey, session?.versus?.seed],
  );
  useEffect(() => {
    // Toca o resultado só quando a partida termina agora, não ao reabrir uma já concluída.
    if (finished && !wasFinished.current && session) {
      const { p, ai } = session.scores;
      sfx(p > ai ? "win" : p === ai ? "draw" : "lose");
      if (p > ai) void celebrate(player.animations);
      setResultOpen(true);
      const pay = payState.current;
      setDoubleCoins(
        doubleableCoins({
          result: p > ai ? "win" : p === ai ? "draw" : "loss",
          daily,
          online: !!online,
          unpaid: pay.key === sessionKey && pay.unpaid,
          tutorial: pay.tutorial,
          paid: session.paid,
        }),
      );
      reach("first_duel_end", {
        result: p > ai ? "win" : p === ai ? "draw" : "loss",
        mode,
        score_player: p,
        score_rival: ai,
        duration_s: Math.round((Date.now() - levelOpened.current) / 1000),
      });
      // Jogador que voltou (uma vez só): também conta ao terminar um duelo em outro dia.
      const day = today();
      const back = daysSinceFirstPlay(usePlayer.getState().player, day);
      if (back)
        reach("second_day_duel", {
          mode,
          days_since_first: back,
          trigger: "duel_end",
        });
      update((pl) => (pl.firstDuelDay ? pl : { ...pl, firstDuelDay: day }));
      // Derrota vira marco no Clarity: as gravações de quem perdeu (e talvez desistiu depois).
      if (p < ai) clarityEvent("derrota");
      sendInput(true);
      track("duel_end", {
        ...sourceParam,
        result: p > ai ? "win" : p === ai ? "draw" : "loss",
        mode,
        level: session.versus.level,
        score_player: p,
        score_rival: ai,
        ...(campaign && puzzle
          ? {
              level_number: puzzle.number,
              attempt: levelAttempt.current,
              duration_s: Math.round((Date.now() - levelOpened.current) / 1000),
            }
          : {}),
      });
      if (tower)
        track("tower_end", {
          floor: tower.floor,
          attempt: tower.attempt + 1,
          result: p > ai ? "win" : p === ai ? "draw" : "loss",
          duration_s: Math.round((Date.now() - levelOpened.current) / 1000),
          ...(p > ai && chestCoins(tower.floor)
            ? { chest: chestCoins(tower.floor) }
            : {}),
        });
      // Vídeo de tela cheia: conta a partida do dia (o tutorial não conta).
      if (!pay.tutorial) {
        noteStreakPlay();
        noteDuelEnd();
        leftResult.current = true;
      }
    }
    if (!finished) setDoubleCoins(0);
    // Atribuição das campanhas: o Appodeal (e o AppsFlyer junto) liga já na primeira partida.
    if (finished && !wasFinished.current)
      window.setTimeout(
        () => startMediationEarly("first_match"),
        EARLY_START_DELAY_MS,
      );
    wasFinished.current = finished;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);
  // Pausa da plataforma (aba escondida, portal, anúncio): a vez do rival espera e recomeça ao voltar.
  const platformPaused = useGamePaused();
  useEffect(() => {
    if (!botTurn || platformPaused) return;
    botStep.current();
    return () => {
      botTimers.current.forEach((t) => window.clearTimeout(t));
      botTimers.current = [];
      botSkip.current = null;
      setBotReveal(null);
    };
  }, [
    botTurn,
    platformPaused,
    session?.versus?.rngCount,
    sessionKey,
    player.animations,
  ]);
  // Ao vivo: a jogada do amigo chega do servidor (uma jogada nova tem número maior que o da tela).
  const incoming = online?.incoming;
  const incomingRev = incoming?.versus.rngCount;
  useEffect(() => {
    if (!incoming || !session) return;
    if (incoming.versus.rngCount <= session.versus.rngCount) return;
    rivalMoved.current(incoming);
    return () => {
      botTimers.current.forEach((t) => window.clearTimeout(t));
      botTimers.current = [];
      setBotReveal(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingRev, sessionKey]);
  // Avisa uma vez quando o curinga chega ao banco.
  const hasJoker = !!session?.rack.some((id) => session.tiles[id].joker);
  const hadJoker = useRef(hasJoker);
  useEffect(() => {
    if (hasJoker && !hadJoker.current) {
      sfx("hint");
      setMessage(MT.jokerArrived);
    }
    hadJoker.current = hasJoker;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasJoker]);
  // Relógio opcional: ao zerar, a jogada pendente é confirmada (ou a vez passa).
  const inTutorial =
    !player.tutorialDone && !daily && !casual && puzzle?.number === 1;
  // Palavra guiada do tutorial: a primeira jogada monta essa palavra (ver `TutorialCoach`).
  // Depois de confirmada (ou pulada) ela fica marcada em `tipsSeen` ("palavra").
  const firstDone = player.tipsSeen.includes("palavra");
  // Segunda palavra guiada: na volta da vez, a pista escolhida que o banco fecha inteira é guiada
  // como a primeira (mão na letra e "“Some da vista” é SUMIR"). Ela ocupa o lugar dos balões "Por
  // turnos" e "Resolva a charada", que travavam a tela logo depois da primeira palavra (Playgama,
  // 23/12/2026: a maioria de quem fazia a 1ª palavra saía neles). Fica marcada em "pista".
  const [secondId, setSecondId] = useState<string | null>(null);
  const secondCandidate = (() => {
    if (
      secondId ||
      !inTutorial ||
      !firstDone ||
      player.tipsSeen.includes("pista") ||
      !puzzle ||
      !session ||
      session.versus?.turn !== "p" ||
      // Só depois que o rival jogou: quem pulou a primeira palavra não cai direto noutra.
      !session.versus.rngCount ||
      engine?.complete(session) ||
      session.history.some(
        (k) => session.letters[k] && !session.locked.includes(k),
      )
    )
      return undefined;
    const fits = (id: string | undefined) => {
      const w = id ? puzzle.words.find((x) => x.id === id) : undefined;
      if (!w || w.id === guidedWord?.id) return undefined;
      const g = guided(w, session);
      return g.filled === 0 && guideUsable(g, session) ? g : undefined;
    };
    return fits(selected) ?? fits(tutorialPick(puzzle, session)?.wordId);
  })();
  useEffect(() => {
    if (!secondCandidate) return;
    setSecondId(secondCandidate.wordId);
    setSelected(secondCandidate.wordId);
    setTarget(secondCandidate.next?.key ?? null);
  }, [secondCandidate?.wordId]); // eslint-disable-line react-hooks/exhaustive-deps
  const secondWord =
    puzzle?.words.find((w) => w.id === (secondId ?? secondCandidate?.wordId)) ??
    undefined;
  const guideWord = firstDone ? secondWord : guidedWord;
  const guide =
    inTutorial && guideWord && session ? guided(guideWord, session) : undefined;
  const guideActive =
    !!guide &&
    !!session &&
    !player.tipsSeen.includes(firstDone ? "pista" : "palavra") &&
    guideUsable(guide, session);
  const coachOn =
    guideActive &&
    session?.versus?.turn === "p" &&
    !!engine &&
    !engine.complete(session);
  // Funil do tutorial no Clarity: cada fase da palavra guiada vira uma "tela" (as dicas 1/4 a 4/4
  // marcam a delas em `TutorialTip`); a primeira letra colocada vira marco. Ao sair do tutorial a
  // tela volta a ser a da partida.
  // A fase 1 começa já nas letras (`startOnLetters`): a pista fica acesa no tabuleiro, sem o balão de
  // texto que pedia "Entendi" (Playgama 23/12/2026: 57% saíam nele sem tocar em nada).
  const [clueSeen, setClueSeen] = useState(true);
  const coachPhase =
    coachOn && !firstDone && guide && !guide.confirmed
      ? guide.filled === 0
        ? clueSeen
          ? "tutorial_1_palavra"
          : "tutorial_0_pista"
        : guide.complete
          ? "tutorial_3_confirmar"
          : "tutorial_2_letras"
      : null;
  useEffect(() => {
    if (coachPhase) clarityScreen(coachPhase);
  }, [coachPhase]);
  // Funil do tutorial: o jogador passou da pista (tocou nela ou já pôs letra). Uma vez por jogador,
  // como os outros marcos do funil (`milestones`, não `tipsSeen`, que são as dicas do tutorial).
  const clueStep = inTutorial && clueSeen;
  useEffect(() => {
    if (clueStep)
      reach("tutorial_clue_viewed", { word_length: guide?.cells.length ?? 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clueStep]);
  const letterSent = useRef(false);
  // Como cada letra entra: toque no banco (padrão), arrasto, casa do tabuleiro ou teclado. Quem
  // chama `insert` por outro caminho marca antes; `noteInput` conta e volta ao padrão.
  const letterVia = useRef<InputVia>("tap");
  const lastVia = useRef<InputVia>("tap");
  const inputCounts = useRef<Record<InputVia, number>>({ ...NO_INPUT });
  const noteInput = (via: InputVia) => {
    inputCounts.current[via] += 1;
    lastVia.current = via;
    letterVia.current = "tap";
  };
  // Uma vez por partida: ao terminar o duelo ou ao sair dele (outra fase, revanche, menu).
  const inputSent = useRef(false);
  const inputMode = useRef(mode);
  inputMode.current = mode;
  const sendInput = (finished: boolean) => {
    if (inputSent.current) return;
    const sum = inputSummary(inputCounts.current, pointerKind());
    if (!sum) return;
    inputSent.current = true;
    track("input_method", {
      ...sum,
      mode: inputMode.current,
      finished: finished ? "true" : "false",
    });
  };
  const sendInputRef = useRef(sendInput);
  sendInputRef.current = sendInput;
  useEffect(() => {
    inputCounts.current = { ...NO_INPUT };
    inputSent.current = false;
    return () => sendInputRef.current(false);
  }, [sessionKey]);
  const guideStarted = inTutorial && (guide?.filled ?? 0) > 0;
  useEffect(() => {
    if (!guideStarted || letterSent.current) return;
    letterSent.current = true;
    track("tutorial_letter", {
      word_length: guide?.cells.length ?? 0,
      via: lastVia.current,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideStarted]);
  // Volta à tela da partida só quando o tutorial termina de fato (concluído ou pulado), não a cada
  // render em que a fase some por um instante (isso repetia etapas no funil).
  const tutorialDone = player.tutorialDone;
  const wasDone = useRef(tutorialDone);
  useEffect(() => {
    if (!wasDone.current && tutorialDone) clarityScreen("partida_aventura");
    wasDone.current = tutorialDone;
  }, [tutorialDone]);
  // A palavra guiada foi confirmada: conta uma vez só (fica marcada em `tipsSeen`). Confirmada a
  // segunda, o tutorial termina ali: o jogador já montou duas palavras e leu uma charada.
  const guideConfirmed = !!guide?.confirmed;
  useEffect(() => {
    if (!inTutorial || !guideConfirmed) return;
    if (!firstDone) {
      // Uma palavra guiada só (24/12/2026): a segunda, com a charada resolvida e a mão, e o balão
      // "Resolva a charada" pareciam "jogar pelo jogador" (PlaytestCloud e o dono). A "pista" fica
      // marcada junto; seguem só as notas curtas da vez do rival e da sua vez (3/4 e 4/4). Depois
      // vale o guia livre, que espera um tempo parado, e o Assistente de jogo.
      track("tutorial_word_done", { word_length: guide?.cells.length ?? 0 });
      update((p) => {
        const add = ["palavra", "pista"].filter((k) => !p.tipsSeen.includes(k));
        return add.length ? { ...p, tipsSeen: [...p.tipsSeen, ...add] } : p;
      });
    } else if (secondWord && !player.tipsSeen.includes("pista")) {
      track("tutorial_complete");
      update((p) => ({
        ...p,
        tutorialDone: true,
        tipsSeen: p.tipsSeen.includes("pista")
          ? p.tipsSeen
          : [...p.tipsSeen, "pista"],
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inTutorial, guideConfirmed, firstDone]);
  // Tutorial e primeiro duelo: quando a vez volta ao jogador, a palavra escolhida precisa fechar
  // com o banco (ou ao menos ter uma casa que ele preencha); senão, troca para uma que feche.
  const firstDuel = !daily && !casual && !online && easyDuel(session);
  useEffect(() => {
    if (
      !(inTutorial || firstDuel) ||
      guideActive ||
      !puzzle ||
      !session ||
      session.versus?.turn !== "p"
    )
      return;
    const pendingNow = session.history.some(
      (k) => session.letters[k] && !session.locked.includes(k),
    );
    if (pendingNow || engine?.complete(session)) return;
    const w = puzzle.words.find((x) => x.id === selected);
    const cells = w ? positions(w) : [];
    const cur =
      cells.find((c) => c.key === target && !session.letters[c.key]) ??
      cells.find((c) => !session.letters[c.key]);
    const playable =
      !!cur &&
      session.rack.some(
        (id) =>
          !session.tiles[id].joker && session.tiles[id].letter === cur.letter,
      );
    // No primeiro duelo só fica a palavra que fecha com o banco; antes dele, basta uma casa.
    const closes = !!w && !!engine?.rack.completes(session, w);
    if (closes || (!firstDuel && playable)) return;
    const pick = tutorialPick(puzzle, session);
    if (!pick) return;
    setSelected(pick.wordId);
    setTarget(pick.cell);
    // Só na volta da vez (e na abertura): a escolha do jogador no meio da vez é respeitada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    inTutorial,
    sessionKey,
    session?.versus?.rngCount,
    session?.versus?.turn,
  ]);
  // Guia livre: depois das duas palavras guiadas, o resto do primeiro duelo da fase 1 segue com o
  // mesmo balão (a charada resolvida, a próxima letra e a mãozinha), sem escurecer a tela nem barrar
  // jogada nenhuma. Vale para a pista escolhida enquanto o banco a fecha; o jogador pode ocultar.
  // Playgama, 23–24/12/2026: de 85 que terminavam o tutorial, 71 saíam no meio da fase 1, quase
  // metade sem pôr uma letra sozinhos (a 3ª palavra em inglês era STEED, "Rider's horse").
  const freeGuideWord =
    !inTutorial &&
    firstDuel &&
    !!puzzle &&
    puzzle.number === 1 &&
    !player.stars[puzzle.id] &&
    player.tipsSeen.includes("pista") &&
    !player.tipsSeen.includes("guia") &&
    player.assistAuto !== false &&
    !!session &&
    session.versus?.turn === "p" &&
    !engine?.complete(session)
      ? puzzle.words.find((w) => w.id === selected)
      : undefined;
  const freeState =
    freeGuideWord && session ? guided(freeGuideWord, session) : undefined;
  const freeUsable =
    freeState && session && guideUsable(freeState, session)
      ? freeState
      : undefined;
  // O guia livre espera o jogador ficar parado (sem pôr letra) por FREE_GUIDE_IDLE_MS na vez: quem
  // já sabe o que fazer joga sem balão nem mão (24/12/2026; antes ele aparecia na hora). Depois de
  // aparecer, fica até o fim da vez naquela palavra.
  const freeTurnKey = freeUsable
    ? `${freeGuideWord?.id}:${session?.versus?.rngCount}`
    : "";
  const [freeShownKey, setFreeShownKey] = useState("");
  useEffect(() => {
    if (!freeTurnKey || freeShownKey === freeTurnKey) return;
    const id = window.setTimeout(
      () => setFreeShownKey(freeTurnKey),
      FREE_GUIDE_IDLE_MS,
    );
    return () => window.clearTimeout(id);
    // A cada letra posta o relógio recomeça.
  }, [freeTurnKey, freeShownKey, session?.history.length]);
  const freeGuide =
    freeUsable && freeShownKey === freeTurnKey ? freeUsable : undefined;
  // No duelo ao vivo vale o tempo da sala; nas outras partidas, a opção do jogador.
  const turnSeconds = online ? (online.turnSeconds ?? 0) : TURN_SECONDS;
  // O relógio aparece nas duas vezes (no lugar do VS); só a vez de quem joga aqui passa sozinha.
  const clockOn =
    (online ? turnSeconds > 0 : player.turnTimer) &&
    !inTutorial &&
    !!engine &&
    !!session &&
    !engine.complete(session);
  const timerActive = clockOn && session?.versus.turn === "p";
  // Início da vez com relógio (a assistência só mostra uma etapa se ainda sobrar tempo).
  const turnStartedAt = useRef<number | null>(null);
  useEffect(() => {
    turnStartedAt.current = timerActive ? Date.now() : null;
  }, [timerActive, session?.versus?.rngCount, sessionKey]);
  useEffect(() => {
    if (!timerActive) return;
    const t = window.setTimeout(() => expireTurn.current(), turnSeconds * 1000);
    return () => window.clearTimeout(t);
  }, [timerActive, session?.versus?.rngCount, sessionKey, turnSeconds]);
  // Reiniciar na barra de cima (Layout): só nas partidas contra o computador fora da Torre e do
  // Desafio do Dia (lá seria uma tentativa a mais) e fora do tutorial. A ação é a da revanche.
  const restartRef = useRef<() => void>(() => {});
  const setRestart = useMatchRestart((r) => r.set);
  const canRestart =
    !!session && !online && !daily && !tower && !inTutorial && !finished;
  useEffect(() => {
    setRestart(
      canRestart
        ? { disabled: botTurn, onRestart: () => restartRef.current() }
        : undefined,
    );
  }, [canRestart, botTurn, setRestart]);
  useEffect(() => () => setRestart(undefined), [setRestart]);
  // Assistência automática quando o jogador fica parado (assistanceConfig, useAssistSuggestion,
  // useStuckHelp). A condição de "ativa" (sem coach, janela, dica do tour ou vídeo) é posta mais
  // abaixo, no render. Desligada no online e no Desafio do Dia; a intensidade cai com a fase.
  const stuckActive = useRef(false);
  const stuckQuote = session ? hintQuote(session) : undefined;
  const hintFreeNow = !!stuckQuote && stuckQuote.freeReason !== null;
  const assistMode: AssistMode = online
    ? "online"
    : daily
      ? "daily"
      : tower
        ? "tower"
        : casual
          ? "casual"
          : "campaign";
  // Índice de Domínio (game/mastery): em "observe" (padrão) só calcula e grava; em "active" ele
  // substitui o ajuste por desempenho da v3 (`player.assist`), sem dois sistemas ao mesmo tempo.
  // O "Assistente de jogo" aparece no cartão da pista onde há sugestões (fora do duelo ao vivo e do
  // Desafio do Dia, que não têm assistência).
  // Só nas fases 1 a 10 da Aventura (ASSIST_UNTIL).
  const assistOffered = !!puzzle && assistantPhase(assistMode, puzzle.number);
  const [assistAsk, setAssistAsk] = useState(false);
  const assistParams = {
    mode: assistMode,
    level_number: String(puzzle?.number ?? 0),
  };
  const [control] = useState(masteryControl);
  const mastery = useMasteryTracker({
    collect:
      !!session &&
      !!puzzle &&
      assistMode !== "online" &&
      assistMode !== "daily" &&
      // As palavras guiadas ficam de fora (o guia dá a resposta): não medem o que ele sabe.
      !coachOn &&
      !freeGuide,
    control,
    puzzle,
    session,
    sessionKey,
    selected,
    activeRef: stuckActive,
    finished,
    assistEligible: player.assistAuto !== false && assistOffered,
  });
  const phaseAssistance =
    session && puzzle && !finished
      ? assistanceFor({
          mode: assistMode,
          puzzleNumber: puzzle.number,
          firstTry: !player.stars[puzzle.id],
          prefs: {
            auto: player.assistAuto !== false,
            motion:
              player.assistMotion !== false && prefs.enabled && !prefs.reduced,
          },
          progress: control === "active" ? undefined : player.assist,
          freeHint: hintFreeNow,
        })
      : undefined;
  const assistance = resolveAssistance({
    base: phaseAssistance,
    control,
    mastery: player.mastery,
    contextual: mastery.contextual,
  });
  // Palavra que o próprio jogador escolheu (tocando a pista ou a casa): a sugestão vai nela, se ela
  // tiver jogada.
  const [userWord, setUserWord] = useState<string>();
  const assist = useAssistSuggestion({
    enabled: !!assistance,
    puzzle,
    session,
    sessionKey,
    // No primeiro duelo a pista aberta na volta da vez é a que o banco fecha: a ajuda vai nela.
    prefer: firstDuel
      ? selected || undefined
      : userWord && userWord === selected
        ? userWord
        : undefined,
    turnKey: session?.versus
      ? `${session.versus.turn}:${session.versus.rngCount}`
      : undefined,
  });
  const suggestion = assist.suggestion;
  // Sem sugestão, nada para destacar (só a Dica grátis); palavra no limite de revelação: só a pista.
  const assistSteps = !assistance
    ? []
    : assistance.steps.filter((st) =>
        !suggestion ? st === 5 : suggestion.revealable || st === 1 || st === 5,
      );
  const stuckWord = puzzle?.words.find((w) => w.id === selected);
  // Partida em andamento: maior etapa mostrada e erros, para o ajuste por desempenho no fim.
  const assistMatch = useRef({ key: "", maxStep: 0, wrong: 0, live: false });
  // Etapa mostrada da sugestão atual (para `assist_followed`).
  const assistShown = useRef<{
    s: LiveSuggestion;
    step: StuckStep;
    at: number;
  } | null>(null);
  const nudgesSent = useRef(new Set<string>());
  // `stuck_nudge_shown` vai UMA vez por sugestão, com a maior etapa que ela alcançou: as etapas
  // ficam guardadas aqui e o evento sai quando vem outra sugestão, a partida muda, a página sai ou
  // o app vai para segundo plano.
  const pendingNudge = useRef<{
    id: string;
    step: StuckStep;
    steps: number;
    params: Record<string, string | number | boolean>;
  } | null>(null);
  const flushNudge = () => {
    const n = pendingNudge.current;
    if (!n) return;
    pendingNudge.current = null;
    track("stuck_nudge_shown", {
      ...n.params,
      step: ASSIST_STEP_NAMES[n.step],
      steps: n.steps,
    });
  };
  const flushNudgeRef = useRef(flushNudge);
  useLayoutEffect(() => {
    flushNudgeRef.current = flushNudge;
  });
  useEffect(() => () => flushNudgeRef.current(), [sessionKey]);
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) flushNudgeRef.current();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);
  const stuckHelp = useStuckHelp({
    enabled: !!assistance && assistSteps.length > 0,
    activeRef: stuckActive,
    steps: assistSteps,
    times: assistance?.times,
    resetKey: `${sessionKey}|${selected ?? ""}`,
    softKey: suggestion?.id,
    letters: session?.letters,
    cells: stuckWord
      ? positions(stuckWord).map((c) => ({ key: c.key, letter: c.letter }))
      : [],
    canAdvance: () => {
      const start = turnStartedAt.current;
      return (
        start === null ||
        Date.now() - start <= turnSeconds * 1000 - ASSIST_TURN_MARGIN_MS
      );
    },
    onWrong: () => {
      assistMatch.current.wrong += 1;
    },
    onStep: (step, reason) => {
      const s = suggestion;
      const id = s?.id ?? `${sessionKey}:-`;
      // Uma vez por etapa de cada sugestão.
      const key = `${id}:${step}`;
      if (nudgesSent.current.has(key)) return;
      nudgesSent.current.add(key);
      if (s && step >= 2) assist.reveal(s);
      mastery.noteShown(s?.wordId ?? selected ?? "", step);
      if (s && step <= 4)
        assistShown.current = {
          s,
          step,
          at:
            assistShown.current?.s.id === s.id
              ? assistShown.current.at
              : Date.now(),
        };
      assistMatch.current.maxStep = Math.max(
        assistMatch.current.maxStep,
        step === 5 ? 0 : step,
      );
      if (freeWord.current) freeWord.current.nudge = true;
      // Jogador antigo: na primeira ajuda que aparecer, um aviso único de que dá para desligar.
      const fresh = usePlayer.getState().player;
      if (fresh.assistStart?.veteran && !fresh.assistNoticeSeen) {
        setMessage(MT.assistNotice);
        update((p) => ({ ...p, assistNoticeSeen: true }));
        track("assist_notice_shown", {
          step: ASSIST_STEP_NAMES[step],
          tier: assistance?.tier ?? "",
          wins_before: fresh.assistStart.wins,
        });
      }
      const pending = pendingNudge.current;
      if (pending?.id === id) {
        pending.step = Math.max(pending.step, step) as StuckStep;
        pending.steps += 1;
        return;
      }
      flushNudge();
      pendingNudge.current = {
        id,
        step,
        steps: 1,
        params: {
          reason,
          tier: assistance?.tier ?? "",
          free_available: hintFreeNow,
          mode: assistMode,
          suggestion_id: id,
          ...(puzzle ? { level_number: puzzle.number } : {}),
        },
      };
    },
  });
  // Começou a jogar (tocou numa peça ou numa casa): a ajuda some e a contagem recomeça.
  const interactRef = useRef(stuckHelp.interact);
  useLayoutEffect(() => {
    interactRef.current = stuckHelp.interact;
  });
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.closest?.(".board-card, .letter-bank")) interactRef.current();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, []);
  // Seguiu a sugestão: pôs uma letra certa na palavra sugerida depois de alguma etapa (1 por
  // sugestão).
  const lettersForAssist = useRef(session?.letters);
  useEffect(() => {
    const before = lettersForAssist.current ?? {};
    const now = session?.letters ?? {};
    lettersForAssist.current = session?.letters;
    const shown = assistShown.current;
    if (!shown || !puzzle || before === now) return;
    const w = puzzle.words.find((x) => x.id === shown.s.wordId);
    if (!w) return;
    const hit = positions(w).find(
      (c) => now[c.key] === c.letter && before[c.key] !== c.letter,
    );
    if (!hit) return;
    assistShown.current = null;
    mastery.noteFollowed(shown.s.wordId, shown.step);
    track("assist_followed", {
      step: ASSIST_STEP_NAMES[shown.step],
      same_cell: hit.key === shown.s.cell,
      ms_since_nudge: Date.now() - shown.at,
      tier: assistance?.tier ?? "",
      suggestion_id: shown.s.id,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.letters]);
  // Ajuste por desempenho ao fim de uma partida da Aventura jogada agora (não ao reabrir uma
  // terminada): mais leve depois de vitórias fáceis, mais forte de volta quando ele trava.
  useEffect(() => {
    const m = assistMatch.current;
    if (m.key !== sessionKey)
      assistMatch.current = {
        key: sessionKey,
        maxStep: 0,
        wrong: 0,
        live: !finished,
      };
    else if (!finished) m.live = true;
    if (!finished || !assistMatch.current.live || !session) return;
    assistMatch.current.live = false;
    if (
      control === "active" ||
      player.assistAuto === false ||
      !puzzle ||
      !assistantPhase(assistMode, puzzle.number)
    )
      return;
    const base = assistanceFor({
      mode: "campaign",
      puzzleNumber: puzzle.number,
      firstTry: false,
      prefs: { auto: true, motion: true },
      progress: player.assist,
      freeHint: false,
    });
    const cap = Math.max(0, ...(base?.steps ?? [0])) as StuckStep;
    const result = nextAssistProgress(player.assist ?? ASSIST_PROGRESS, {
      won: session.scores.p > session.scores.ai,
      maxStep: assistMatch.current.maxStep as StuckStep,
      cap,
      wrong: assistMatch.current.wrong,
    });
    update((p) => ({ ...p, assist: result }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, sessionKey]);
  // Primeira palavra livre (depois da palavra guiada): começo, trocas de pista, erros e se saiu
  // ou acertou. Só para quem ainda não terminou o primeiro duelo.
  const freeWord = useRef<FreeWordAttempt | null>(null);
  const freeWordReady =
    !!session &&
    !!puzzle &&
    !online &&
    !daily &&
    !casual &&
    !tower &&
    !finished &&
    !coachOn &&
    session.versus.turn === "p" &&
    (player.tutorialDone || player.tipsSeen.includes("palavra")) &&
    !reached(player, "first_duel_end") &&
    !reached(player, "first_free_word_completed");
  useEffect(() => {
    if (!freeWordReady || freeWord.current || !stuckWord || !session) return;
    const cells = positions(stuckWord);
    const empty = cells.filter((c) => !session.letters[c.key]).length;
    freeWord.current = {
      startedAt: Date.now(),
      initialWordId: stuckWord.id,
      initialLength: cells.length,
      initialEmpty: empty,
      otherWords: new Set(),
      wrong: 0,
      switches: 0,
      hint: false,
      nudge: false,
    };
    reach("first_free_word_started", {
      initial_word_length: cells.length,
      initial_empty_cells: empty,
      level_number: puzzle?.number ?? 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freeWordReady, stuckWord?.id]);
  // Troca de pista = pôr letra numa pista diferente da sugerida (só tocar casas não conta: um toque
  // pode alternar entre a horizontal e a vertical da mesma casa).
  const lettersBefore = useRef(session?.letters);
  useEffect(() => {
    const before = lettersBefore.current ?? {};
    const now = session?.letters ?? {};
    lettersBefore.current = session?.letters;
    const a = freeWord.current;
    if (!a || !puzzle || session?.versus.turn !== "p") return;
    const initial = puzzle.words.find((w) => w.id === a.initialWordId);
    const inInitial = new Set(
      initial ? positions(initial).map((c) => c.key) : [],
    );
    for (const [k, l] of Object.entries(now)) {
      if (!l || before[k] === l || inInitial.has(k)) continue;
      if (selected) a.otherWords.add(selected);
    }
    a.switches = a.otherWords.size;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.letters]);
  // Saiu da partida sem acertar a 1ª palavra livre (pode não chegar se o app for fechado à força: o
  // abandono principal é medido pelo funil, started sem completed).
  useEffect(
    () => () => {
      const a = freeWord.current;
      freeWord.current = null;
      if (
        !a ||
        reached(usePlayer.getState().player, "first_free_word_completed")
      )
        return;
      track("first_free_word_abandoned", freeWordParams(a));
    },
    [sessionKey],
  );
  // Teclado no computador: digitar a letra joga a peça, Backspace devolve a última e Enter
  // confirma. Na Playgama 93% jogam no Windows e quase metade saía da fase 1 sem pôr letra (25/12):
  // digitar era o gesto natural e não fazia nada. O tratador real é montado depois que a partida
  // carrega (`onKey.current`); aqui fica só a escuta, uma vez.
  const onKey = useRef<((e: KeyboardEvent) => void) | null>(null);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => onKey.current?.(e);
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  if (towerLoading)
    return (
      <div className="page-heading">
        <p>{towerT.loading}</p>
      </div>
    );
  if (!puzzle || !engine || !session)
    return (
      <div className="page-heading">
        <h1>{MT.levelNotFound}</h1>
        <Link to="/">{MT.backToMap}</Link>
      </div>
    );
  if (
    !daily &&
    !casual &&
    puzzle.number > 1 &&
    !player.stars[levels[puzzle.number - 2].id]
  )
    return (
      <div className="page-heading">
        <h1>{MT.lockedTitle}</h1>
        <p>{MT.lockedText}</p>
        <Link to={backTo}>{MT.backToMap}</Link>
      </div>
    );
  const versus = session.versus;
  const mine = versus.turn === "p";
  const word = puzzle.words.find((w) => w.id === selected);
  const active = word ? positions(word) : [];
  const solved = engine.solved(session);
  const complete = engine.complete(session);
  const shortDuel = roundOf(session);
  // Progresso da palavra escolhida: letras já na grade (confirmadas ou não) e o que fechar vale.
  const filled = active.filter((c) => session.letters[c.key]).length;
  const wordClosed = !!word && solved.some((w) => w.id === word.id);
  // Na vez do rival, a pista escolhida pelo jogador aparece no painel; sem escolha, vale o último aviso.
  const waitingPreview = botTurn && chosenWhileWaiting && !!word && !wordClosed;
  const showMessage = feedback || !word || (botTurn && !waitingPreview);
  // Outro aviso qualquer (rival, item, erro) troca o texto e as etiquetas saem sozinhas.
  const summary =
    moveSummary && summaryText(moveSummary) === message ? moveSummary : null;
  // Casa 2×/3× ainda vazia na palavra escolhida: até o jogador pontuar numa, a linha explica o que é.
  const multHere = player.tipsSeen.includes("mult")
    ? undefined
    : active
        .map((c) => (session.letters[c.key] ? 0 : engine.rack.bonus[c.key]))
        .find((m) => m && m > 1);
  const current =
    active.find((c) => c.key === target && !session.letters[c.key]) ??
    active.find((c) => !session.letters[c.key]);
  const pending = (cell: string) =>
    !!session.letters[cell] && !session.locked.includes(cell);
  const pendingCount = session.history.filter(pending).length;
  // Dicas da fase 1, uma por vez, na ordem em que as mecânicas aparecem.
  const seen = player.tipsSeen;
  const tip: TipId | undefined =
    inTutorial && !player.tourDone && !complete
      ? !seen.includes("inicio") && !guidedWord
        ? "inicio"
        : // Sem balão "Por turnos": a jogada do rival já mostra o +1 e "Sua vez!". A charada vira a
          // segunda palavra guiada; o balão "Resolva a charada" só fica para quando o banco não
          // fecha nenhuma pista (sem segunda palavra guiada).
          mine &&
            (seen.includes("palavra") || !guidedWord) &&
            session.versus.rngCount > 0 &&
            !secondWord &&
            !seen.includes("pista")
          ? "pista"
          : // Trocar e Dica esperam a vez seguinte: três balões seguidos era demais. Na 3ª jogada do
            // rival, a última rodada antes do fim do 1º duelo de 4 rodadas (era a 4ª, com 6).
            mine &&
              seen.includes("pista") &&
              !seen.includes("trocar") &&
              session.versus.rngCount >= 3
            ? "trocar"
            : undefined
      : undefined;
  const hasPending = pendingCount > 0;
  // A vez do computador pode ser pulada (não no online: lá o tempo é do amigo ou imita uma pessoa).
  const canSkipRival = botTurn && !online && player.animations;
  // Uma camada de orientação por vez: janela aberta > tutorial guiado > dica > curinga > faixa.
  const layer = activeLayer({
    modalOpen: swapping !== null || itemsOpen,
    complete,
    coach: coachOn,
    tip: !!tip,
    // Offline, a dica espera o rival terminar: o jogador vê a jogada antes de ler sobre ela.
    tipHeld: botTurn && !online,
    // Com o guia livre na tela o balão do curinga espera a próxima partida: ele travava a 4ª
    // jogada da fase 1, logo depois do tutorial.
    joker: hasJoker && mine && !player.jokerTourDone && !freeGuide,
    strip: inTutorial,
  });
  // A ajuda conta o tempo só na vez do jogador, sem nada na frente (janela, coach, dica do tour,
  // curinga) e sem o vídeo do tutorial aberto.
  stuckActive.current =
    mine &&
    !botTurn &&
    !complete &&
    !coachOn &&
    !freeGuide &&
    layer !== "modal" &&
    layer !== "tip" &&
    layer !== "joker";
  const effectCells = (type: "LETTER_PLACED" | "HINT_REVEALED") =>
    new Set(
      fx.effects.flatMap(({ event }) =>
        event.type === type ? [event.cellId] : [],
      ),
    );
  const placedCells = effectCells("LETTER_PLACED");
  const revealedCells = effectCells("HINT_REVEALED");
  const hinting = revealedCells.size > 0;
  const rack = session.rack.map((tileId) => session.tiles[tileId]);
  /**
   * Troca de letras grátis para quem venceu menos de FREE_SWAP_WINS fases da Aventura (fora do
   * duelo ao vivo). 19/12/2026: jogador novo travou na fase 1 sem a letra da pista e sem moedas
   * para trocar, e desistiu.
   */
  const freeSwap =
    !online && levels.filter((l) => player.stars[l.id]).length < FREE_SWAP_WINS;
  const swapCost = freeSwap ? 0 : swapPrice(swapping?.length ?? 0);
  /** Novato troca o banco inteiro de uma vez; os demais, até economy.swapMax peças. */
  const swapMax = freeSwap ? economy.rackMax : economy.swapMax;
  const swapResult = swapping?.length
    ? engine.swap(session, swapping, word, swapMax)
    : undefined;
  /** Revanche: na campanha troca de grade (quem perdeu não joga de novo as mesmas palavras). */
  const replay = () => {
    // Desafio do dia: uma chance por dia, sem revanche (a grade é a mesma).
    if (daily) return;
    // Torre: tentar de novo é outra tentativa no mesmo andar (outra grade, outro rival).
    if (tower) {
      const t = usePlayer.getState().player.tower;
      if (tower.floor === currentFloor(t))
        navigate(
          `/play/${towerId(tower.floor, t?.attempts ?? tower.attempt + 1)}`,
        );
      return;
    }
    // Na campanha a revanche troca de grade: quem perdeu não joga de novo as mesmas palavras.
    const count = variantCount(puzzle.id);
    const rotate = !daily && !casual && !online && count > 1;
    const variant = ((player.variants?.[puzzle.id] ?? 0) + 1) % count;
    const grid = rotate ? levelGrid(puzzle.id, variant) : undefined;
    const fresh = (grid ? new PuzzleEngine(grid) : engine).start(
      `${sessionKey}:${Date.now()}`,
      botLevel,
    );
    update((p) => ({
      ...p,
      variants: grid ? { ...p.variants, [puzzle.id]: variant } : p.variants,
      sessions: { ...p.sessions, [sessionKey]: fresh },
    }));
    setSelected("");
    setMessage(grid ? MT.newGrid : MT.startOver);
  };
  restartRef.current = () => {
    track("match_restart", {
      level_id: puzzle.id,
      round: session.versus.rngCount,
      score_player: session.scores.p,
      score_rival: session.scores.ai,
    });
    replay();
  };
  const bookModeName = tower ? "tower" : daily ? "daily" : "adventure";
  const commit = (
    next: Session,
    cost = 0,
    before: (p: typeof player) => typeof player = (p) => p,
    source: CoinSource = "partida",
  ) => {
    coinSource(source);
    let added: string[] = [];
    let prevSession: Session | undefined;
    const l = contentLang();
    const bookBefore = usePlayer.getState().player.book;
    const result = update((p) => {
      // Primeira jogada do jogador nesta partida: começa a contar as descobertas de novo.
      const prev = p.sessions[sessionKey];
      prevSession = prev;
      if (!prev || !Object.values(prev.owners).includes("p"))
        resetBookSession(sessionKey);
      const out = settleSession(before(p), next, cost, {
        engine,
        puzzleId: puzzle.id,
        sessionKey,
        daily,
        casual,
        online: !!online,
        date,
        towerFloor: tower?.floor,
        lang: l,
      });
      added = noteBookWords(sessionKey, l, p.book, out.book);
      return out;
    });
    if (added.length) {
      const cat = bookCatalog(l);
      const after = usePlayer.getState().player.book;
      if (trackBookPlay(bookBefore, after, added, cat, bookModeName))
        update((p) =>
          p.book && !p.book.seen.includes("first_discovery")
            ? {
                ...p,
                book: {
                  ...p.book,
                  seen: [...p.book.seen, "first_discovery"].sort(),
                },
              }
            : p,
        );
    }
    if (added.length && bookEnabled()) {
      const cat = bookCatalog(l);
      // Cada palavra nova sai do meio dela na grade e voa até o botão do livro.
      const had = new Set(
        prevSession ? engine.solved(prevSession).map((w) => w.id) : [],
      );
      const fresh = engine.solved(next).filter((w) => !had.has(w.id));
      flyBookWords(
        added.map((word) => {
          const w = fresh.find((f) => bookKey(f.answer) === word);
          const rects = (w ? positions(w) : [])
            .map((c) => document.querySelector(`[data-cell="${c.key}"]`))
            .filter((el): el is Element => !!el)
            .map(stageRect);
          const board = cardRef.current
            ? stageRect(cardRef.current)
            : undefined;
          const x = rects.length
            ? (Math.min(...rects.map((r) => r.left)) +
                Math.max(...rects.map((r) => r.right))) /
              2
            : (board?.left ?? 0) + (board?.width ?? 0) / 2;
          const y = rects.length
            ? (Math.min(...rects.map((r) => r.top)) +
                Math.max(...rects.map((r) => r.bottom))) /
              2
            : (board?.top ?? 0) + (board?.height ?? 0) / 2;
          return { word, rarity: cat?.words[word]?.[1] ?? 0, x, y };
        }),
      );
    }
    return result;
  };
  /** Casas das palavras que a jogada fechou (para o "+N" da palavra inteira). */
  const closedCells = (before: Session, after: Session) => {
    const had = new Set(engine.solved(before).map((w) => w.id));
    return engine
      .solved(after)
      .filter((w) => !had.has(w.id))
      .flatMap((w) => positions(w).map((c) => c.key));
  };
  /** Mostra a jogada do rival (letra a letra, com som e pontos) e grava o resultado. */
  const showRivalMove = (turn: {
    session: Session;
    gained: number;
    bonus: number;
    passed: boolean;
  }) => {
    const fresh = turn.session.locked.filter(
      (k) => !session.locked.includes(k),
    );
    const animated = player.animations && fresh.length > 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      botSkip.current = null;
      setBotReveal(null);
      commit(turn.session);
      const total = turn.gained + turn.bonus;
      setLastBot({
        cells: fresh,
        gained: turn.gained,
        total,
        passed: turn.passed,
      });
      const closed = closedCells(session, turn.session);
      reach("first_rival_turn", {
        mode,
        passed: turn.passed,
        letters: fresh.length,
      });
      if (turn.gained) {
        popScore(fresh, turn.gained, turn.bonus, "ai", closed);
        popMultipliers(fresh, engine.rack.bonus);
      }
      if (turn.gained) {
        if (closed.length) sfx("word", turn.gained);
        else if (!animated) sfx("botMove", turn.gained);
      } else sfx("botPass");
      const rounds = roundOf(turn.session);
      const last =
        !!rounds &&
        rounds.round === rounds.rounds &&
        rounds.rounds > 1 &&
        !engine.complete(turn.session);
      if (!online) {
        // A jogada fica clara: as casas novas piscam sozinhas; no erro, o rosto do rival balança.
        if (fresh.length) setBotPing(true);
        else setRivalMiss((k) => k + 1);
      }
      const news =
        (turn.passed
          ? MT.botPassed(rival.name)
          : turn.gained
            ? MT.botGained(rival.name, turn.gained, total)
            : MT.botMissed(rival.name)) + (last ? MT.lastRound : "");
      // O jogador acabou de errar: o erro continua na tela junto com a jogada do rival. Do lembrete
      // só fica a regra dos pontos (a do primeiro erro); os outros dão lugar ao que o rival fez.
      if (!online && summary?.move.returned) {
        const both: MoveSummary = {
          ...summary,
          note: summary.note === MT.wrongRule ? summary.note : undefined,
          rival: news,
        };
        setMoveSummary(both);
        setMessage(summaryText(both));
      } else setMessage(news);
    };
    const at = (ms: number, fn: () => void) =>
      botTimers.current.push(window.setTimeout(fn, ms));
    // O oponente da procura pensa como uma pessoa, mesmo sem animações.
    const human = online?.bot ? humanThinkMs(fresh.length, Math.random) : 0;
    if (!player.animations) {
      at(human, finish);
      return;
    }
    // Contra o computador dá para pular a espera: tocar mostra a jogada inteira na hora.
    if (!online)
      botSkip.current = () => {
        botTimers.current.forEach((t) => window.clearTimeout(t));
        botTimers.current = [];
        finish();
      };
    // O rival "pensa" mais quando a jogada é maior e coloca as letras uma a uma. Ao vivo o amigo
    // já pensou: as letras entram logo.
    const think = online?.bot
      ? human
      : online
        ? 250
        : fresh.length
          ? 500 + 130 * Math.min(fresh.length, 4)
          : // Errar ou passar também leva um instante: dá tempo de ver que a vez é do rival.
            1200 + (turn.passed ? 0 : 200);
    fresh.forEach((cell, i) =>
      at(think + BOT_LETTER_MS * i, () => {
        setBotReveal((r) => ({ ...r, [cell]: turn.session.letters[cell] }));
        sfx("botMove", 1);
      }),
    );
    at(think + BOT_LETTER_MS * fresh.length + (fresh.length ? 320 : 0), finish);
  };
  botStep.current = () => {
    // Ao vivo quem joga é o amigo: a vez dele chega pelo servidor (ver `rivalMoved`).
    if (online && !online.bot) return;
    const turn = opponentTurn(engine, session);
    showRivalMove({
      session: turn.session,
      gained: turn.gained,
      bonus: turn.bonus,
      passed: turn.plan.wordId === null,
    });
  };
  rivalMoved.current = (shared) => {
    // A grade mudou na vez do amigo: se as letras deste jogador não servem mais, ele recebe outras.
    const next = engine.rack.ensurePlayable(shared);
    const gained = next.locked.filter(
      (k) => !session.locked.includes(k),
    ).length;
    const scored = next.scores.ai - session.scores.ai;
    showRivalMove({
      // Os erros deste jogador não vêm do servidor: valem os da tela.
      session: { ...next, misses: session.misses },
      gained,
      bonus: Math.max(0, scored - gained),
      passed: gained === 0 && scored === 0,
    });
  };
  const afford = (cost: number) => {
    if (player.coins >= cost) return true;
    setMessage(MT.noCoins);
    sfx("error");
    return false;
  };
  const guideName = guideWord
    ? positions(guideWord)
        .map((c) => c.letter)
        .join("")
    : "";
  const choose = (wordId: string, cell?: string) => {
    const w = puzzle.words.find((w) => w.id === wordId)!;
    // Tutorial: clicar numa casa vazia da palavra guiada joga a letra dela (no computador o gesto
    // natural é clicar no tabuleiro, e antes nada acontecia).
    const spot =
      coachOn && guide && mine && cell
        ? guide.cells.find((c) => c.key === cell && !session.letters[c.key])
        : undefined;
    const tile =
      spot && rack.find((t) => !t.joker && normalize(t.letter) === spot.letter);
    if (tile) {
      letterVia.current = "cell";
      if (!insert(tile.id, spot.key)) letterVia.current = "tap";
      return w;
    }
    // Tutorial: enquanto a palavra guiada não sai, as outras pistas esperam.
    if (coachOn && guide && wordId !== guide.wordId) {
      setMessage(MT.buildFirst(guideName));
      return w;
    }
    if (botTurn) setChosenWhileWaiting(true);
    setSelected(wordId);
    setUserWord(wordId);
    setTarget(cell ?? null);
    setMessage(
      engine.solved(session).some((s) => s.id === wordId)
        ? MT.wordFound
        : MT.hint,
    );
    return w;
  };
  const insert = (tileId: string, cellKey = current?.key) => {
    if (!mine) {
      // Tocou o banco na vez do rival: falha de interação (não entendeu a vez).
      if (!complete) mastery.noteFailure();
      return false;
    }
    if (coachOn && guide) {
      // Tutorial: a letra vai para uma casa da palavra guiada que pede essa letra (qualquer ordem).
      const letter = session.tiles[tileId]?.letter;
      const want = (key?: string) =>
        guide.cells.find(
          (c) =>
            c.key === key && c.letter === letter && !session.letters[c.key],
        );
      const spot =
        want(cellKey) ??
        guide.cells.find((c) => c.letter === letter && !session.letters[c.key]);
      if (!spot) {
        setMessage(MT.notInWord(guideName));
        tileFlights.reject(tileId);
        sfx("error");
        return false;
      }
      cellKey = spot.key;
    }
    if (!word) {
      setMessage(MT.tapClue);
      mastery.noteFailure();
      return false;
    }
    if (!cellKey || complete) return false;
    const next = engine.insert(
      session,
      coachOn && guide ? guide.wordId : word.id,
      tileId,
      cellKey,
    );
    if (next === session) return false;
    mastery.notePlace();
    noteInput(letterVia.current);
    setMessage(MT.confirmWhenDone);
    setTarget(null);
    const from = rectOf(`[data-tile="${tileId}"]`);
    commit(next);
    tileFlights.launch(
      tileId,
      session.tiles[tileId].joker ? "★" : session.tiles[tileId].letter,
      from,
      () => rectOf(`[data-cell="${cellKey}"]`),
    );
    sfx("place");
    return true;
  };
  // Soltar uma letra vale para qualquer casa não confirmada: seleciona a palavra dela e
  // substitui uma letra pendente que já esteja lá.
  drop.current = (tileId, cell) => {
    if (!mine || complete) return false;
    const target = engine.matrix().find((c) => c.key === cell);
    const belongs =
      target?.kind === "letter"
        ? puzzle.words.filter((w) => target.wordIds.includes(w.id))
        : [];
    if (!cell || !belongs.length || session.locked.includes(cell)) {
      setMessage(MT.dropOpen);
      mastery.noteFailure();
      return false;
    }
    if (coachOn && guide) {
      // Tutorial: só casas da palavra guiada, e só com a letra que cada uma pede.
      const spot = guide.cells.find((c) => c.key === cell);
      if (!spot) {
        setMessage(MT.buildFirst(guideName));
        return false;
      }
      if (session.tiles[tileId]?.letter !== spot.letter) {
        setMessage(MT.squareNeeds(spot.letter));
        tileFlights.reject(tileId);
        sfx("error");
        return false;
      }
    }
    const w =
      (coachOn && guide
        ? belongs.find((x) => x.id === guide.wordId)
        : undefined) ??
      belongs.find((x) => x.id === selected) ??
      belongs.find((x) => !solved.some((s) => s.id === x.id)) ??
      belongs[0];
    // Letra já colocada (ainda não confirmada) é movida; letra do banco é inserida.
    const from = session.tiles[tileId]?.cell;
    if (from === cell) return true;
    const next = from
      ? engine.relocate(session, w.id, from, cell!)
      : engine.insert(session, w.id, tileId, cell);
    if (next === session) {
      setMessage(MT.dropOpen);
      return false;
    }
    if (!from) {
      mastery.notePlace();
      noteInput("drag");
    }
    setSelected(w.id);
    setTarget(null);
    setMessage(pending(cell) ? MT.letterSwapped : MT.confirmWhenDone);
    commit(next);
    sfx(pending(cell) ? "replace" : "place");
    return true;
  };
  const unplace = (cell: string) => {
    const next = engine.remove(session, word, cell);
    if (!next) return;
    setTarget(null);
    const tile = Object.values(session.tiles).find((t) => t.cell === cell);
    const from = rectOf(`[data-cell="${cell}"]`);
    commit(next);
    if (tile)
      tileFlights.launch(tile.id, tile.joker ? "★" : tile.letter, from, () =>
        rectOf(`[data-tile="${tile.id}"]`),
      );
    sfx("remove");
    setMessage(MT.letterBack);
  };
  const confirm = () => {
    if (!mine || complete) return;
    // Tutorial: o ✓ só vale com a palavra guiada inteira (nunca vira "passar" nem jogada parcial).
    if (coachOn && guide && !guide.complete) {
      setMessage(MT.finishToConfirm(guideName));
      return;
    }
    // Palavra inteira confirmada com o guia livre na tela: quantos passam da 3ª palavra.
    if (freeGuide?.complete)
      track("guide_word_done", { word_length: freeGuide.cells.length });
    const r = engine.confirm(session, "p");
    setLastBot(null);
    setTarget(null);
    setPulse((n) => n + 1);
    fx.emit(
      r.wrongCells.map((cellId) => ({
        type: "LETTER_REJECTED" as const,
        cellId,
        letter: session.letters[cellId] ?? "",
      })),
    );
    // Ao vivo cada vez confirmada tem um número: é por ele que o amigo sabe que há jogada nova.
    const count = versus.rngCount + (online && !online.bot ? 1 : 0);
    const next: Session = engine.complete(r.session)
      ? { ...r.session, versus: { ...versus, rngCount: count } }
      : { ...r.session, versus: { ...versus, turn: "ai", rngCount: count } };
    // Letras erradas voltam ao banco voando, da casa até o lugar delas.
    const rejected = r.wrongCells.flatMap((cellId) => {
      const tile = Object.values(session.tiles).find((t) => t.cell === cellId);
      return tile ? [{ tile, from: rectOf(`[data-cell="${cellId}"]`) }] : [];
    });
    commit(next);
    online?.onTurn(next);
    for (const { tile, from } of rejected)
      tileFlights.launch(
        tile.id,
        tile.letter,
        from,
        () => rectOf(`[data-tile="${tile.id}"]`),
        true,
      );
    const closed = closedCells(session, r.session);
    const fresh = r.session.locked.filter((k) => !session.locked.includes(k));
    // Índice de Domínio: confirmação processada (erro de resposta não é falha de interação) e as
    // palavras que o motor aceitou agora.
    if (!r.passed)
      mastery.noteConfirm(
        r.wrongCells,
        puzzle.words
          .filter(
            (w) =>
              !wordAccepted(w, session) &&
              wordAccepted(w, r.session) &&
              positions(w).some((c) => fresh.includes(c.key)),
          )
          .map((w) => w.id),
      );
    // 1ª palavra livre: conta os erros e mede o acerto quando o motor aceita uma palavra do jogador.
    const attempt = freeWord.current;
    if (attempt) {
      attempt.wrong += r.wrongCells.length;
      // Palavra aceita = todas as casas certas e travadas agora, com alguma travada nesta jogada.
      const accepted = (w: PuzzleWord, x: Session) =>
        PuzzleValidator.correct(w, x) &&
        positions(w).every((c) => x.locked.includes(c.key));
      const doneWords = puzzle.words.filter(
        (w) =>
          !accepted(w, session) &&
          accepted(w, r.session) &&
          positions(w).some((c) => fresh.includes(c.key)),
      );
      if (doneWords.length) {
        freeWord.current = null;
        const initial = doneWords.find((w) => w.id === attempt.initialWordId);
        reach("first_free_word_completed", {
          ...freeWordParams(attempt, {
            length: positions(initial ?? doneWords[0]).length,
            initial: !!initial,
          }),
          level_number: puzzle.number,
        });
      }
    }
    if (!r.passed) {
      reach("first_move", {
        mode,
        correct: fresh.length,
        wrong: r.wrongCells.length,
        tutorial: inTutorial,
      });
      // Jogador que voltou: a primeira jogada feita em outro dia que não o da primeira (uma vez só).
      const now = usePlayer.getState().player;
      if (!reached(now, "second_day_duel")) {
        const day = today();
        const back = daysSinceFirstPlay(now, day);
        if (back)
          reach("second_day_duel", {
            mode,
            days_since_first: back,
            trigger: "move",
          });
        else if (!now.firstPlayDay && !now.firstDuelDay)
          update((pl) => (pl.firstPlayDay ? pl : { ...pl, firstPlayDay: day }));
      }
    }
    if (closed.length)
      reach("first_word", {
        mode,
        letters: closed.length,
        tutorial: inTutorial,
      });
    if (r.gained) {
      popScore(fresh, r.gained, r.bonus, "p", closed);
      popMultipliers(fresh, engine.rack.bonus);
      // Pontuou numa casa 2×/3×: a legenda dos multiplicadores já cumpriu o papel.
      if (
        fresh.some((k) => engine.rack.bonus[k]) &&
        !player.tipsSeen.includes("mult")
      )
        update((p) => ({ ...p, tipsSeen: [...p.tipsSeen, "mult"] }));
    }
    popPenalty(r.wrongCells, r.penalty);
    if (r.passed) sfx("pass");
    else if (r.gained) sfx(closed.length ? "word" : "correct", r.gained);
    else sfx("wrong");
    if (r.passed) setMessage(MT.youPassed);
    else {
      // Primeiro erro que tira ponto: a regra, uma vez só (o tutorial não a conta mais).
      const firstPenalty = r.penalty > 0 && !player.tipsSeen.includes("erro");
      if (firstPenalty)
        update((p) => ({ ...p, tipsSeen: [...p.tipsSeen, "erro"] }));
      const played: MoveSummary = {
        move: {
          won: r.gained + r.bonus,
          penalty: r.penalty,
          returned: r.returned,
        },
        // Até o fim do primeiro duelo, letra errada lembra a regra: o banco não forma a resposta inteira.
        note: firstPenalty
          ? MT.wrongRule
          : r.wrongCells.length &&
              (inTutorial || !reached(player, "first_duel_end"))
            ? MT.onlyFitting
            : undefined,
      };
      setMoveSummary(played);
      setMessage(summaryText(played));
    }
  };
  onKey.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (!mine || complete || swapping !== null || itemsOpen) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest?.("input, textarea, select, [contenteditable]")) return;
    // Balão do tutorial, folha ou diálogo na frente: o teclado não joga por trás dele.
    if (document.querySelector(".react-joyride__tooltip, [role='dialog']"))
      return;
    if (e.key === "Enter") {
      if (!pendingCount) return;
      e.preventDefault();
      confirm();
      return;
    }
    if (e.key === "Backspace") {
      const last = [...session.history].reverse().find(pending);
      if (!last) return;
      e.preventDefault();
      unplace(last);
      return;
    }
    if (e.key.length !== 1) return;
    const letter = normalize(e.key);
    if (!/^[A-ZÑ]$/.test(letter)) return;
    // Tutorial: a casa da palavra guiada que pede essa letra; fora dele, a casa da vez.
    const tile = rack.find((t) => !t.joker && t.letter === letter);
    if (!tile) {
      e.preventDefault();
      setMissing((m) => ({ letter, n: (m?.n ?? 0) + 1 }));
      sfx("error");
      return;
    }
    e.preventDefault();
    letterVia.current = "key";
    if (!insert(tile.id)) letterVia.current = "tap";
  };
  const firstOpen = () =>
    word && !solved.some((s) => s.id === word.id)
      ? word
      : puzzle.words.find((w) => !solved.some((s) => s.id === w.id));
  // Itens da loja: só na vez do jogador, fora do tutorial; o uso é gasto quando funciona.
  const itemCounts = {
    curinga: itemCount(player, "curinga"),
    vogal: itemCount(player, "vogal"),
    maonova: itemCount(player, "maonova"),
  };
  // Compra rápida: dentro da folha de itens, sem sair do tabuleiro (vale também no duelo ao vivo).
  const quickBuy = (id: ItemId) => {
    const item = SHOP_ITEMS.find((i) => i.id === id)!;
    if (player.coins < item.preco) {
      setMessage(MT.noCoinsBuy(item.preco));
      sfx("error");
      return;
    }
    coinSource("loja_item");
    update((p) => buyItem(p, id));
    sfx("buy");
    track("item_bought", { item: id, price: item.preco, source: "partida" });
    setMessage(MT.bought(item.nome));
  };
  const applyJoker = () => {
    const next = mine && !complete ? engine.addJoker(session, word) : undefined;
    setItemsOpen(false);
    if (!next) {
      setMessage(MT.noJokerRoom);
      sfx("error");
      return;
    }
    commit(next, 0, (p) => spendItem(p, "curinga"));
    track("item_used", { item: "curinga" });
    sfx("hint");
    setMessage(MT.jokerAdded);
  };
  const applyNewHand = () => {
    const next = mine && !complete ? engine.newHand(session, word) : undefined;
    setItemsOpen(false);
    if (!next) {
      setMessage(MT.noNewHand);
      sfx("error");
      return;
    }
    const swapped = next.rack.filter((id) => !session.rack.includes(id)).length;
    commit(next, 0, (p) => spendItem(p, "maonova"));
    track("item_used", { item: "maonova", swapped });
    sfx("hint");
    setMessage(MT.newHandDone(swapped));
  };
  const applyVowel = (letter: string) => {
    const next =
      mine && !complete ? engine.takeLetter(session, letter, word) : undefined;
    setItemsOpen(false);
    if (!next) {
      setMessage(MT.vowelNotNeeded(letter));
      sfx("error");
      return;
    }
    commit(next, 0, (p) => spendItem(p, "vogal"));
    track("item_used", { item: "vogal", letter });
    sfx("hint");
    setMessage(MT.vowelAdded(letter));
  };
  const hint = () => {
    if (hintBusy.current) return;
    hintBusy.current = true;
    try {
      // Sessão e jogador mais recentes (não os do render): um toque repetido já vê a dica anterior.
      const fresh = usePlayer.getState().player;
      const now = fresh.sessions[sessionKey] ?? session;
      const target = firstOpen();
      const quote = hintQuote(now, fresh);
      if (!quote) {
        setMessage(MT.hintLimit);
        sfx("error");
        return;
      }
      const cost = quote.cost;
      if (coachOn || !mine || !target || complete) return;
      if (fresh.coins < cost) {
        // Sem moedas: aviso com o vídeo premiado (a dica entra sozinha depois dele).
        sfx("error");
        const params = {
          ...sourceParam,
          // Em texto: as dimensões do GA4 com parâmetro numérico chegavam vazias (19/12/2026).
          cost: String(cost),
          coins: fresh.coins,
          mode,
          ...(campaign && puzzle ? { level_number: puzzle.number } : {}),
        };
        setNoCoins({ cost, params });
        track("hint_no_coins", params);
        return;
      }
      const next = engine.hint(now, target.id);
      if (!next) {
        // Dica não aplicada: nada é cobrado nem gasto.
        setMessage(MT.noHint);
        sfx("error");
        return;
      }
      const cell = (next.hinted ?? []).find((k) => !now.hinted?.includes(k));
      const hintWord = puzzle.words.find((w) =>
        positions(w).some((c) => c.key === cell),
      );
      setSelected((hintWord ?? target).id);
      setTarget(null);
      // Sessão nova, moedas e dica de boas-vindas gravadas juntas, numa atualização só.
      commit(
        next,
        cost,
        quote.consumeStarterHint
          ? spendStarterHint
          : quote.consumeVideoHint
            ? spendVideoHint
            : undefined,
        "dica",
      );
      track("hint_used", {
        ...sourceParam,
        n: next.hints ?? 1,
        price: cost,
        free_reason: quote.freeReason ?? "none",
        mode,
        level: session.versus.level,
        ...(campaign && puzzle ? { level_number: puzzle.number } : {}),
      });
      sfx("hint");
      setMessage(MT.hintPlaced);
      if (freeWord.current) freeWord.current.hint = true;
      mastery.noteHint((hintWord ?? target).id, cost === 0);
      stuckHelp.progress();
    } finally {
      hintBusy.current = false;
    }
  };
  hintRef.current = hint;
  const confirmSwap = () => {
    if (!swapping?.length) return;
    if (!swapResult) {
      setMessage(MT.noSwap);
      return;
    }
    if (!afford(swapCost)) return;
    // As peças trocadas saem do banco com uma animação própria (medida antes de sumirem).
    if (fxHost)
      fx.emit(
        (swapping ?? []).flatMap((id) => {
          const el = fxHost.querySelector(`[data-tile="${id}"]`);
          return el
            ? [
                {
                  type: "TILE_SWAP_OUT" as const,
                  letter: session.tiles[id].letter,
                  rect: measureElement(fxHost, el),
                },
              ]
            : [];
        }),
      );
    commit(swapResult, swapCost);
    track("letters_swap", {
      count: swapping.length,
      cost: String(swapCost),
      free: freeSwap ? "sim" : "nao",
    });
    sfx("swap");
    setSwapping(null);
    setMessage(MT.swapped);
  };
  const toggleSwap = (tileId: string) =>
    setSwapping((sel) =>
      !sel
        ? sel
        : sel.includes(tileId)
          ? sel.filter((t) => t !== tileId)
          : sel.length < swapMax
            ? [...sel, tileId]
            : sel,
    );
  const winner =
    session.scores.p === session.scores.ai
      ? "draw"
      : session.scores.p > session.scores.ai
        ? "win"
        : "loss";
  // Partida terminada: o resultado pode ser compartilhado. O desafio do dia vai sem as letras (a
  // grade é a mesma para todos naquela data); Aventura e Casual vão com o tabuleiro de letras.
  const shareResult =
    !complete || online
      ? undefined
      : daily
        ? dailyShareText({
            date,
            session,
            rival: rival.name,
            streak: currentStreak(player.daily, date),
          })
        : boardShareText({
            title: tower
              ? towerT.share(tower.floor)
              : casual
                ? MT.shareCasual(theme?.nome, puzzle.cols, puzzle.rows)
                : MT.shareLevel(puzzle.number, mapOf(puzzle.world).nome),
            puzzle,
            session,
            rival: rival.name,
          });
  expireTurn.current = () => {
    if (!mine || complete) return;
    setSwapping(null);
    confirm();
    setMessage((m) => MT.timeUp(m));
    setMoveSummary((s) => s && { ...s, timeUp: true });
  };
  // Tutorial da fase 1 (só na campanha, para quem ainda não o concluiu).
  const tutorial =
    !player.tutorialDone && !daily && !casual && puzzle.number === 1;
  /**
   * Pular: encerra o gesto em andamento (as letras postas ficam) e conta onde parou. Na palavra
   * guiada pula só ela: a partida segue curta, com as mesmas letras, e as dicas de 4 passos
   * continuam (quem pulava ali caía numa cruzadinha inteira sem orientação nenhuma e desistia).
   * Nas dicas de 4 passos ("rival") encerra o tutorial.
   */
  const skipTutorial = (step: "word" | "confirm" | "rival") => {
    letterDrag.cancel();
    track("tutorial_skipped", {
      step,
      letters_placed: guide?.filled ?? 0,
      word_length: guide?.cells.length ?? 0,
    });
    // Quem pula o tutorial também não recebe o guia livre do resto da partida ("guia").
    const mark = (seen: string[], ...ids: string[]) => [
      ...seen,
      ...ids.filter((id) => !seen.includes(id)),
    ];
    update((p) =>
      step === "rival"
        ? { ...p, tutorialDone: true, tipsSeen: mark(p.tipsSeen, "guia") }
        : {
            ...p,
            tipsSeen: mark(p.tipsSeen, firstDone ? "pista" : "palavra", "guia"),
          },
    );
  };
  /** Ocultar o guia livre: ele não volta (a ajuda por inatividade continua). */
  const hideFreeGuide = () => {
    track("guide_hidden", {
      letters_placed: freeGuide?.filled ?? 0,
      word_length: freeGuide?.cells.length ?? 0,
    });
    update((p) =>
      p.tipsSeen.includes("guia")
        ? p
        : { ...p, tipsSeen: [...p.tipsSeen, "guia"] },
    );
  };
  const tutorialStep = botTurn ? 3 : hasPending ? 2 : 1;
  // Primeiro passo: a peça do banco que serve na casa azul brilha sozinha, e o passo diz qual é.
  const spotlight =
    tutorial && !guideActive && tutorialStep === 1 && mine && current
      ? rack.find(
          (t) => !t.joker && t.letter === engine.rack.solution[current.key],
        )
      : undefined;
  // O que a assistência mostra agora (sempre uma letra só, e nada fora da vez do jogador):
  // 1 a pista sugerida brilha; 2 a peça pulsa; 3 a peça e a casa brilham; 4 a mão arrasta;
  // 5 a Dica grátis pulsa (a peça e a casa continuam, sem a mão).
  const assistStep =
    mine && !coachOn && !freeGuide && suggestion ? stuckHelp.step : 0;
  const assistWordCells =
    assistStep >= 1 && suggestion
      ? positions(
          puzzle.words.find((w) => w.id === suggestion.wordId) ??
            puzzle.words[0],
        ).map((c) => c.key)
      : undefined;
  const assistTile =
    assistStep >= 2 && suggestion ? suggestion.tile : undefined;
  const assistCell =
    assistStep >= 3 && suggestion ? suggestion.cell : undefined;
  const assistHand = assistStep === 4 && suggestion ? suggestion : undefined;
  // Vitória na campanha: rival seguinte e, se for o caso, mundo novo.
  const campaignWin = !daily && !casual && winner === "win";
  const world = mapOf(puzzle.world);
  const worldList = worldLevels(world.id);
  const worldDone = worldList.filter((l) => player.stars[l.id]).length;
  const nextWorld = maps[maps.indexOf(world) + 1];
  const unlocked =
    campaignWin && nextWorld && worldDone === worldList.length
      ? nextWorld.nome
      : undefined;
  // Depois das primeiras vitórias, quem ainda não chamou um amigo é convidado para o duelo online.
  const inviteOnline =
    campaignWin &&
    !online &&
    puzzle.number <= INVITE_UNTIL_LEVEL &&
    !player.invitedFriends?.length &&
    !player.activeOnline;
  // Fiéis (quem volta outro dia) procuram duelo online quase 3x mais (66% × 24%, GA4 10–15/12/2026):
  // da fase 2 até a DUEL_PUSH_UNTIL, quem nunca procurou oponente vê o convite em destaque.
  const duelPush =
    campaignWin &&
    !online &&
    !tower &&
    onlineAvailable() &&
    puzzle.number >= 2 &&
    puzzle.number <= DUEL_PUSH_UNTIL &&
    !player.onlineSearched;
  // Torre: vencer o andar leva ao próximo (o rival dele aparece no botão).
  const towerNext =
    tower && winner === "win" && (player.tower?.best ?? 0) >= tower.floor
      ? {
          to: `/play/${towerId(tower.floor + 1, 0)}`,
          rival: towerOpponent(tower.floor + 1, 0, player.tower?.seed ?? 0),
        }
      : undefined;
  // A última fase da Aventura vencida abre a torre: o botão leva para ela.
  const toTower = !online && campaignWin && puzzle.number === levels.length;
  const nextTo = towerNext
    ? towerNext.to
    : toTower
      ? "/torre"
      : !daily && !casual && winner === "win" && puzzle.number < levels.length
        ? `/play/${levels[puzzle.number].id}`
        : undefined;
  return (
    <div
      className={`puzzle-page ${player.highContrast ? "high-contrast" : ""} ${roomy ? "roomy" : ""} ${player.assistMotion === false ? "assist-still" : ""}`}
      ref={setFxHost}
      data-tutorial={tutorial && !complete ? tutorialStep : undefined}
      data-spotlight={spotlight ? "" : undefined}
    >
      <section className="puzzle-status" aria-label={MT.levelProgress}>
        <div className="puzzle-top">
          <Link
            className="round-button"
            aria-label={MT.back}
            to={backTo}
            onClick={(e) => {
              // Duelo ao vivo em andamento: sair sem querer deixava o amigo encerrar a partida.
              if (online?.leaveWarning && !window.confirm(online.leaveWarning))
                e.preventDefault();
            }}
          >
            <ArrowLeft />
          </Link>
          {/* Título só para leitor de tela: a linha de cima fica com os dois jogadores (tabuleiro maior).
              Na tela larga ele aparece no topo do placar, na coluna da esquerda. */}
          <div className="sr-only puzzle-heading">
            <span className="eyebrow">
              {online ? (
                MT.liveDuel
              ) : (
                <>
                  {daily
                    ? MT.dailyChallenge
                    : tower
                      ? towerT.floorEyebrow(tower.floor)
                      : casual
                        ? `CASUAL · ${theme ? theme.nome.toUpperCase() : `${puzzle.cols}×${puzzle.rows}`}`
                        : MT.duel}{" "}
                  · {OPPONENT_LEVELS[versus.level].label.toUpperCase()}
                </>
              )}
            </span>
            <h2>
              {online
                ? MT.against(shortName(rival))
                : daily
                  ? MT.dailyTitle
                  : tower
                    ? floorSpec(tower.floor).boss
                      ? `${towerT.floor(tower.floor)} · ${towerT.boss}`
                      : towerT.floor(tower.floor)
                    : casual
                      ? theme
                        ? MT.gridN(puzzle.number)
                        : MT.freePlay
                      : MT.levelN(puzzle.number)}
            </h2>
          </div>
          <VersusPanel
            player={{
              face: avatarOf(player.avatar),
              name: player.name || MT.you,
              score: session.scores.p,
              mood: playerMood.mood,
              moodKey: playerMood.key,
              frame: currentFrame(player),
              plus,
            }}
            rival={{
              face: rival,
              name: shortName(rival),
              score: session.scores.ai,
              mood: reaction.mood,
              moodKey: reaction.key,
              missKey: online ? undefined : rivalMiss || undefined,
              offline: !!online?.rivalOffline && !complete,
              online: complete ? undefined : online?.rivalOnline,
              frame: online?.rivalFrame,
              plus: online?.rivalPlus,
              onClaim: complete ? undefined : online?.onClaimWin,
            }}
            turn={versus.turn}
            finished={complete}
            animate={prefs.enabled}
            glow={glow}
            clock={
              clockOn
                ? {
                    seconds: turnSeconds,
                    key: `${sessionKey}:${session.versus.turn}:${session.versus.rngCount}`,
                  }
                : undefined
            }
          />
          {shortDuel ? (
            // Duelo curto: o que importa é quantas rodadas faltam, não a grade inteira.
            <span
              className={`pill words-pill ${shortDuel.round === shortDuel.rounds && !complete ? "last-round" : ""}`}
              aria-label={MT.roundOf(shortDuel.round, shortDuel.rounds)}
            >
              {shortDuel.round}/{shortDuel.rounds}
              <small aria-hidden="true">{MT.round}</small>
            </span>
          ) : (
            <span
              className="pill words-pill"
              aria-label={MT.wordsClosed(solved.length, puzzle.words.length)}
            >
              {solved.length}/{puzzle.words.length}
              <small aria-hidden="true">{MT.words}</small>
            </span>
          )}
        </div>
        {online?.chat && (
          <DuelBalloons chat={online.chat} rivalName={shortName(rival)} />
        )}
      </section>
      <div className="board-card" ref={cardRef} data-board={board}>
        <ScoreFloats floats={floats} bursts={bursts} trails={trails} />
        <Board
          nudgeCell={assistCell}
          assistCells={assistWordCells}
          boardFrame={board ? boardArt(board) : undefined}
          // Casas grandes (tablet em pé): a pista cresce com elas, em vez de parar em 15px.
          clueMax={wide || grid.cell >= 75 ? 24 : undefined}
          puzzle={puzzle}
          engine={engine}
          session={session}
          grid={grid}
          letterDrag={letterDrag}
          selected={selected}
          active={active}
          currentKey={current?.key}
          mine={mine}
          flash={flash}
          placedCells={placedCells}
          botReveal={botReveal ?? undefined}
          lastBotCells={mine ? lastBot?.cells : undefined}
          lastBotPing={botPing}
          flying={tileFlights.flying}
          revealedCells={revealedCells}
          onChoose={choose}
          onUnplace={unplace}
        />
      </div>
      {complete ? (
        // O resultado fica no bottom sheet (ResultSheet, no fim da tela); aqui só a faixa recolhida.
        <div className="result-sheet-space" aria-hidden="true" />
      ) : (
        <>
          {wide && (
            <ClueList
              words={puzzle.words}
              selected={selected}
              solved={new Set(solved.map((w) => w.id))}
              rotated={grid.rotated}
              onChoose={(id) => {
                if (mine) choose(id);
              }}
            />
          )}
          <section
            className={`selected-word ${assistStep >= 1 && suggestion?.wordId === selected ? "stuck-glow" : ""}`}
          >
            {mine && lastBot && (
              <button
                type="button"
                className="last-move"
                aria-label={MT.lastMove(lastBotText(rival.name, lastBot))}
                onClick={() => {
                  setMessage(lastBotText(rival.name, lastBot));
                  setBotPing(true);
                }}
              >
                {shortName(rival)}: {lastBotChip(lastBot)}
              </button>
            )}
            {!botTurn && word && assistOffered ? (
              <AssistantToggle
                on={player.assistAuto !== false}
                onChange={(on) => {
                  // Desligar passa antes pelo aviso que explica o assistente.
                  if (!on) {
                    setAssistAsk(true);
                    return;
                  }
                  reportAssistant(true, "partida", assistParams);
                  update((p) => ({ ...p, assistAuto: true }));
                }}
              />
            ) : (
              <span className="eyebrow">
                {botTurn
                  ? MT.turnOf(shortName(rival).toUpperCase())
                  : word
                    ? `${(word.direction === "horizontal") !== grid.rotated ? MT.across : MT.down} · ${MT.nLetters(normalize(word.answer).length)}`
                    : MT.tapAClue}
              </span>
            )}
            <h2 className={botTurn && online?.notice ? "notice" : undefined}>
              {botTurn
                ? online
                  ? (online.notice ?? MT.rivalPlaying(rival.name))
                  : MT.rivalThinking(rival.name)
                : (word?.clue ?? MT.pickStart)}
              {botTurn && prefs.enabled && <TurnThinkingEffect />}
            </h2>
            {canSkipRival && (
              <button
                type="button"
                className="skip-rival"
                aria-label={MT.skipRivalLabel(rival.name)}
                onClick={() => botSkip.current?.()}
              >
                {MT.skipRival} ›
              </button>
            )}
            <div className="message-slot">
              <p
                aria-live="polite"
                className={
                  showMessage
                    ? summary
                      ? "msg-summary"
                      : undefined
                    : "message-hidden"
                }
              >
                {summary ? <MoveSummaryChips summary={summary} /> : message}
              </p>
              {!showMessage && word && (
                <p className="word-progress" data-testid="word-progress">
                  {wordClosed ? (
                    MT.wordComplete
                  ) : waitingPreview ? (
                    <>
                      {MT.yourClue}
                      <b>{word.clue}</b>
                      {` · ${filled}/${active.length}`}
                    </>
                  ) : (
                    <>
                      <b>
                        {filled}/{active.length}
                      </b>
                      {filled === active.length
                        ? MT.confirmWithCheck
                        : ` · ${MT.left(active.length - filled)}`}
                      {/* Valor da palavra, com as casas 2× letra e 2× palavra. */}
                      {multHere
                        ? MT.multHint(multHere)
                        : MT.onComplete(engine.wordValue(session, word))}
                    </>
                  )}
                </p>
              )}
              {tutorial && !coachOn && (
                <TutorialTip
                  onShown={(n) => {
                    // Depois de concluído, uma dica que ainda pisca não volta ao funil.
                    if (!usePlayer.getState().player.tutorialDone)
                      clarityScreen(`tutorial_dica_${n}`);
                  }}
                  hidden={layer !== "strip"}
                  step={tutorialStep}
                  letter={spotlight?.letter}
                  botTurn={botTurn}
                  onDone={() => {
                    track("tutorial_complete");
                    update((p) => ({ ...p, tutorialDone: true }));
                  }}
                  onSkip={() => skipTutorial("rival")}
                />
              )}
            </div>
          </section>
          <TurnControls
            chat={online?.chat && <DuelChatButton chat={online.chat} />}
            rack={rack}
            letterDrag={letterDrag}
            mine={mine}
            animated={player.animations}
            fxEnabled={prefs.enabled}
            pendingCount={pendingCount}
            itemsCount={
              tutorial
                ? 0
                : itemCounts.curinga + itemCounts.vogal + itemCounts.maonova
            }
            showItems={!tutorial}
            book={
              bookEnabled() && !casual && !online && !tutorial ? (
                <BookMatchButton
                  sessionKey={sessionKey}
                  animated={player.animations && prefs.enabled}
                />
              ) : undefined
            }
            onItems={() => setItemsOpen(true)}
            spotlight={spotlight?.id}
            pulse={pulse}
            hinting={hinting}
            flying={tileFlights.flying}
            rejected={tileFlights.rejected}
            missing={coachOn ? undefined : missing}
            onInsert={insert}
            swapped={!!session.swapped}
            swapFree={freeSwap}
            onSwap={() => {
              if (coachOn) return;
              setSwapping([]);
              // Quem já abriu a troca descobriu o botão: a dica "Trocar e Dica" não precisa aparecer.
              if (tip === "trocar")
                update((p) => ({ ...p, tipsSeen: [...p.tipsSeen, "trocar"] }));
            }}
            onConfirm={confirm}
            split={wide}
            onHint={hint}
            hintCost={hintQuote(session)?.cost ?? null}
            coins={player.coins}
            videoHints={player.videoHints ?? 0}
            hintOffer={
              hintFreeNow &&
              mine &&
              !coachOn &&
              stuckHelp.step === 5 &&
              assistSteps.includes(5)
            }
            assistTile={assistTile}
            assistTileLevel={assistStep >= 3 ? "glow" : "pulse"}
            confirmLocked={coachOn && !guide?.complete}
            toolsLocked={coachOn}
          />
        </>
      )}
      <TileFlights flights={tileFlights.flights} land={tileFlights.land} />
      {assistHand && layer !== "modal" && (
        <AssistanceOverlay
          key={assistHand.id}
          tile={assistHand.tile}
          cell={assistHand.cell}
          animated
        />
      )}
      {coachOn && guide && (
        <TutorialCoach
          guide={guide}
          word={guideName}
          clue={guideWord?.clue ?? ""}
          clueSeen={clueSeen}
          onClueSeen={() => setClueSeen(true)}
          startOnLetters
          riddle={firstDone}
          // Só no primeiro duelo de verdade: quem revê o tutorial não lê "seu primeiro duelo".
          welcome={
            !firstDone && !reached(player, "first_duel_end")
              ? rival.name
              : undefined
          }
          rack={rack}
          gained={
            guide.complete
              ? engine.previewConfirm(session, "p").gained
              : undefined
          }
          animated={prefs.enabled}
          pressing={letterDrag.pressing}
          alert={missing ? MT.noLetter(missing.letter) : undefined}
          onSkip={() => skipTutorial(guide.complete ? "confirm" : "word")}
        />
      )}
      {freeGuide && freeGuideWord && !coachOn && layer === "none" && (
        <TutorialCoach
          free
          guide={freeGuide}
          word={positions(freeGuideWord)
            .map((c) => c.letter)
            .join("")}
          clue={freeGuideWord.clue}
          clueSeen
          onClueSeen={() => {}}
          startOnLetters
          riddle
          rack={rack}
          gained={
            freeGuide.complete
              ? engine.previewConfirm(session, "p").gained
              : undefined
          }
          animated={prefs.enabled}
          pressing={letterDrag.pressing}
          onSkip={hideFreeGuide}
        />
      )}
      <TipTour
        tip={layer === "tip" ? tip : undefined}
        example={
          word
            ? { clue: word.clue, answer: normalize(word.answer).toUpperCase() }
            : undefined
        }
        onSeen={(id) =>
          update((p) => ({ ...p, tipsSeen: [...p.tipsSeen, id] }))
        }
        onDismissAll={() => update((p) => ({ ...p, tourDone: true }))}
      />
      <JokerTour
        run={layer === "joker"}
        onFinish={() => update((p) => ({ ...p, jokerTourDone: true }))}
      />
      {assistAsk && (
        <AssistantOffSheet
          params={assistParams}
          onKeep={() => setAssistAsk(false)}
          onOff={() => {
            setAssistAsk(false);
            reportAssistant(false, "partida", assistParams);
            update((p) => ({ ...p, assistAuto: false }));
          }}
        />
      )}
      {noCoins && (
        <NoCoinsSheet
          cost={noCoins.cost}
          params={noCoins.params}
          coins={player.coins}
          online={!!online}
          onEarned={() => {
            setNoCoins(null);
            setHintAfterVideo(true);
          }}
          freeHint={freeHintKey !== sessionKey}
          onFree={() => {
            // Entra como uma dica guardada (gasta antes das moedas) e é usada na hora, como a do vídeo.
            setFreeHintKey(sessionKey);
            update((p) => ({ ...p, videoHints: (p.videoHints ?? 0) + 1 }));
            setNoCoins(null);
            setHintAfterVideo(true);
          }}
          onClose={() => setNoCoins(null)}
        />
      )}
      {itemsOpen && (
        <ItemsDialog
          counts={itemCounts}
          vowels={engine.takeable(session, VOWELS)}
          canJoker={!!engine.addJoker(session)}
          canNewHand={!!engine.newHand(session)}
          onNewHand={applyNewHand}
          animated={prefs.enabled}
          coins={player.coins}
          onBuy={quickBuy}
          shopLink={!online}
          onJoker={applyJoker}
          onVowel={applyVowel}
          onCancel={() => setItemsOpen(false)}
        />
      )}
      {swapping && (
        <SwapDialog
          rack={rack}
          selected={swapping}
          cost={swapCost}
          free={freeSwap}
          max={swapMax}
          coins={player.coins}
          canSwap={!!swapResult}
          animated={prefs.enabled}
          onToggle={toggleSwap}
          onCancel={() => setSwapping(null)}
          onConfirm={confirmSwap}
        />
      )}
      {letterDrag.drag &&
        createPortal(
          <div
            ref={letterDrag.ghostRef}
            aria-hidden="true"
            className="drag-letter-ghost"
          >
            {letterDrag.drag.letter}
          </div>,
          document.body,
        )}
      {complete && (
        <ResultSheet
          key={sessionKey}
          result={winner}
          playerName={player.name.trim() || MT.you}
          playerFace={avatarOf(player.avatar)}
          rival={rival}
          mood={reaction.mood}
          moodKey={reaction.key}
          scores={session.scores}
          coins={
            session.paid ??
            (daily
              ? winner === "win"
                ? economy.daily
                : 0
              : duelCoins(winner, !!online))
          }
          stars={
            !daily && !casual && winner === "win"
              ? duelStars(session.scores)
              : 0
          }
          nextTo={nextTo}
          nextRival={
            towerNext
              ? towerNext.rival?.name
              : nextTo
                ? opponentById(OPPONENT_BY_LEVEL[puzzle.number + 1])?.name
                : undefined
          }
          nextRivalId={
            towerNext
              ? towerNext.rival?.id
              : nextTo
                ? OPPONENT_BY_LEVEL[puzzle.number + 1]
                : undefined
          }
          nextLabel={
            tower ? towerT.nextFloor : toTower ? towerT.goTower : undefined
          }
          nextLabelVs={tower ? towerT.nextFloorVs : undefined}
          noRematch={!!towerNext}
          backText={tower ? towerT.backToTower : undefined}
          note={
            towerNext && chestCoins(tower!.floor)
              ? towerT.chestWon(chestCoins(tower!.floor))
              : undefined
          }
          extra={
            temaIA ? (
              <TemaIANota key={puzzle.id} tema={temaIA} puzzleId={puzzle.id} />
            ) : (
              <>
                {daily && !online && (
                  <DailyRankMatchNote
                    date={date}
                    ranked={isRankedSeed(session.versus?.seed, sessionKey)}
                  />
                )}
                <BookResult sessionKey={sessionKey} mode={bookModeName} />
                {/* Vitória: o lembrete de amanhã, uma vez (só no app). */}
                {!online && session.scores.p > session.scores.ai && (
                  <ReminderNudge />
                )}
              </>
            )
          }
          unlocked={unlocked}
          achievements={achievementStatus(player)
            .filter((a) => a.done && !achBase.ids.includes(a.id))
            .map((a) => a.title)}
          daily={daily}
          casual={casual}
          online={!!online}
          backTo={backTo}
          shareResult={shareResult}
          invite={inviteOnline && !duelPush}
          duelPush={duelPush ? puzzle.number : undefined}
          enabled={prefs.enabled}
          onNext={() => setSelected("")}
          onReplay={replay}
          doubleCoins={doubleCoins}
          doubleKey={sessionKey}
          onCollapse={() => {
            if (!resultOpen) return;
            setResultOpen(false);
            // Vitória (em qualquer modo): bom momento para pedir a nota na loja (limites em review.ts).
            if (winner !== "win") return;
            const wins = levels.filter((l) => player.stars[l.id]).length;
            askReviewIfGood(
              player,
              wins,
              (reviewAsks) => update((p) => ({ ...p, reviewAsks })),
              "win",
            );
          }}
        />
      )}
      <FxLayer
        effects={fx.effects}
        container={fxHost}
        reduced={prefs.reduced}
      />
    </div>
  );
}
