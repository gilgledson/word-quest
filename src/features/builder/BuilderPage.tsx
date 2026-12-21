/**
 * Partida do Construtor de Palavras (offline: Aventura, Casual, solo, tutorial e a busca online que
 * caiu para bot). O motor (game/builder) decide tudo; esta tela só monta a jogada, mostra a prévia e
 * chama o motor. O estado oficial fica no jogador (IndexedDB) a cada ação: fechar o app e voltar
 * continua exatamente do mesmo ponto.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Flag,
  Lightbulb,
  SkipForward,
  Repeat,
} from "lucide-react";
import { motion } from "motion/react";
import { connectCells } from "../../game/builder/board";
import { builderLevelById, builderLevels } from "../../game/builder/adventure";
import { BOT_LEVELS } from "../../game/builder/config";
import {
  canExchange,
  exchange,
  pass,
  play,
  previewPlay,
  resign,
  timeoutPass,
  checkEnd,
  type ActionResult,
} from "../../game/builder/game";
import type { LocalBuilderGame } from "../../game/builder/progress";
import type { BuilderLang, Placement, Tile } from "../../game/builder/types";
import type { OpponentProfile } from "../../game/opponents";
import type { FrameId } from "../../game/frames";
import { maps } from "../../data/catalog";
import { opponentById, OPPONENTS } from "../../game/opponents";
import { rivalProfile } from "../../game/online";
import { avatarOf } from "../../game/avatars";
import { currentFrame } from "../../game/frames";
import { boardArt, currentBoard } from "../../game/boards";
import { lang as currentLang } from "../../i18n";
import { BT } from "../../i18n/builder";
import { MT } from "../../i18n/match";
import { useLetterDrag } from "../../hooks/useLetterDrag";
import { useAnimationPrefs } from "../../animations/hooks/useAnimationPrefs";
import { VersusPanel } from "../../components/VersusPanel";
import { OpponentPortrait } from "../../components/OpponentPortrait";
import { ResultSheet } from "../puzzle/ResultSheet";
import { TutorialCoach } from "../puzzle/TutorialCoach";
import type { GuidedState } from "../puzzle/tutorialPick";
import { usePlayer } from "../../stores/player";
import { playSfx } from "../../services/sound";
import { buzz } from "../../services/haptics";
import { celebrate } from "../../services/confetti";
import { coinSource } from "../../services/coinFlow";
import { track } from "../../services/telemetry";
import { builderStarted } from "./builderTelemetry";
import { builderEnabled } from "../../services/featureFlags";
import { BagMeter } from "./BagMeter";
import { BuilderBoard } from "./BuilderBoard";
import { ExchangeDialog } from "./ExchangeDialog";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { MovePreview } from "./MovePreview";
import {
  runBot,
  runNobodyCanPlay,
  runRackAvailability,
  runSuggest,
} from "./botRunner";
import type { MoveAvailability } from "../../game/builder/endgame";
import { economy } from "../../game/engine/types";
import { isPlus, quoteHint } from "../../game/premium";
import {
  newGameFor,
  outcomeOf,
  saveGame,
  settleGame,
  settlementOf,
} from "./localGames";
import {
  tutorialBotMove,
  tutorialGame,
  tutorialGuide,
  tutorialTarget,
  tutorialWords,
} from "./tutorial";
import { useBuilderDictionary } from "./useBuilderDictionary";
import { DictionaryGate } from "./DictionaryGate";
import { afterTutorial, useTutorialGate } from "./tutorialGate";

/** Tempo mínimo do rival "pensando" (a busca em si leva bem menos). */
const BOT_THINK_MS = 900;

export function BuilderRoute() {
  const { key: raw = "" } = useParams();
  const key = decodeURIComponent(raw);
  const lang = currentLang() as BuilderLang;
  // Partida local: sempre o dicionário mais novo (correções valem na hora, inclusive para
  // perceber o fim da partida). Só o duelo online fica preso à versão com que começou.
  const { status, retry } = useBuilderDictionary(lang);
  const gate = useTutorialGate();
  if (!builderEnabled()) return <Navigate to="/" replace />;
  // primeira vez: tutorial antes da partida (a partida do próprio tutorial não é desviada)
  if (gate && key !== "tutorial") return gate;
  if (status.state !== "ready")
    return <DictionaryGate status={status} onRetry={retry} />;
  return (
    <BuilderMatch key={key} gameKey={key} lang={lang} dict={status.dict} />
  );
}

function BuilderMatch({
  gameKey,
  lang,
  dict,
}: {
  gameKey: string;
  lang: BuilderLang;
  dict: import("../../game/builder/dictionary").DawgValidator;
}) {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const prefs = useAnimationPrefs();
  const stored = player.builderGames?.[gameKey];
  // Partida nova da Aventura ou do tutorial: cria na primeira abertura.
  useEffect(() => {
    if (stored) return;
    const fresh =
      gameKey === "tutorial"
        ? tutorialGame(lang, dict.version)
        : newGameFor(gameKey, lang, dict.version);
    if (fresh) {
      update((p) => saveGame(p, gameKey, fresh));
      builderStarted({
        kind: fresh.kind,
        size: fresh.state.config.boardSize,
        tiles: fresh.state.config.totalTiles,
      });
    }
  }, [stored, gameKey, lang, dict.version, update]);
  if (!stored) {
    if (gameKey !== "tutorial" && !gameKey.startsWith("adv:"))
      return <Navigate to="/construtor" replace />;
    return <div className="wb-loading">{BT.dictLoading}</div>;
  }
  return (
    <MatchView
      gameKey={gameKey}
      game={stored}
      dict={dict}
      lang={lang}
      fx={prefs.enabled}
      sound={player.sound}
    />
  );
}

/**
 * Partida online: as ações vão para as Cloud Functions (validação definitiva lá); o estado chega
 * pelo Realtime Database. A tela é a mesma da partida offline.
 */
export interface OnlineDriver {
  act: (
    type: "play" | "pass" | "exchange" | "resign",
    payload?: { placements?: Placement[]; tileIds?: string[] },
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  rival: { face: OpponentProfile; name: string; frame?: FrameId };
  /** Prêmio resgatado do servidor (null enquanto não chegou). */
  pay: { coins: number; xp: number } | null;
  backTo: string;
  /** Chave para lembrar o aviso de fase final neste aparelho. */
  key: string;
}

export function MatchView({
  gameKey,
  game,
  dict,
  lang,
  fx,
  sound,
  online,
}: {
  gameKey: string;
  game: LocalBuilderGame;
  dict: import("../../game/builder/dictionary").DawgValidator;
  lang: BuilderLang;
  fx: boolean;
  sound: boolean;
  online?: OnlineDriver;
}) {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const s = game.state;
  const me = game.me;
  const solo = s.config.players === 1;
  const mine = s.status === "playing" && s.turn === me;
  const rack = s.racks[me];
  const rival =
    online?.rival.face ??
    (game.rivalSeat
      ? rivalProfile({ uid: "", ...game.rivalSeat })
      : (opponentById(game.opponent) ?? OPPONENTS[0]));
  const [sending, setSending] = useState(false);
  const level = game.levelId ? builderLevelById(game.levelId) : undefined;
  const world = level ? maps.find((m) => m.id === level.world) : undefined;
  const tutorial = game.kind === "tutorial";
  const step = game.tutorialStep ?? 0;
  const location = useLocation();
  const navigate = useNavigate();
  /** Para onde o jogador ia antes do tutorial (1ª vez no Construtor). */
  const tutorialNext = tutorial ? afterTutorial(location.search) : "/";
  const skipTutorial = () => {
    track("builder_tutorial_skip", { step });
    update((p) => {
      const games = { ...p.builderGames };
      delete games.tutorial;
      return { ...p, builderTutorialDone: true, builderGames: games };
    });
    navigate(tutorialNext, { replace: true });
  };
  // Tabuleiro comprado na loja: a mesma moldura e as mesmas cores da partida clássica.
  const boardId = currentBoard(player);

  // --- jogada em montagem: peça → casa ---
  const [pending, setPending] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>(() => rack.map((t) => t.id));
  const [message, setMessage] = useState("");
  const [exchanging, setExchanging] = useState<string[] | null>(null);
  // Passar/desistir pedem confirmação numa janela do jogo (sem alerta nativo).
  const [asking, setAsking] = useState<"pass" | "resign" | null>(null);
  const [finalNotice, setFinalNotice] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [resultOpen, setResultOpen] = useState(true);
  /** Mão sem jogada possível nesta vez ("impossible" mostra o aviso e destaca Trocar/Passar). */
  const [rackMoves, setRackMoves] = useState<MoveAvailability | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  // a mão mudou (jogada, troca): novas peças entram no fim, a ordem escolhida das outras fica
  useEffect(() => {
    setOrder((o) => [
      ...o.filter((id) => rack.some((t) => t.id === id)),
      ...rack.filter((t) => !o.includes(t.id)).map((t) => t.id),
    ]);
    setPending((p) =>
      Object.fromEntries(
        Object.entries(p).filter(([id]) => rack.some((t) => t.id === id)),
      ),
    );
  }, [rack]);
  const byId = useMemo(() => new Map(rack.map((t) => [t.id, t])), [rack]);
  const placements = Object.entries(pending).map(([tileId, cell]) => {
    const [row, col] = cell.split(",").map(Number);
    return { tileId, row, col };
  });
  const pendingByCell: Record<string, Tile> = Object.fromEntries(
    Object.entries(pending).map(([id, cell]) => [cell, byId.get(id)!]),
  );
  const analysis = useMemo(
    () => (placements.length ? previewPlay(s, rack, placements, dict) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pending, s.rev, dict],
  );
  const validCells = new Set(
    analysis?.words.filter((w) => w.valid).flatMap((w) => w.cells) ?? [],
  );
  const invalidCells = new Set(
    analysis?.words.filter((w) => !w.valid).flatMap((w) => w.cells) ?? [],
  );
  const hints = useMemo(() => {
    const on = s.config.connectHints && mine;
    const target = tutorial ? tutorialTarget(lang, step) : [];
    return new Set(on ? [...connectCells(s.board), ...target] : target);
  }, [s.config.connectHints, s.board, mine, tutorial, lang, step]);

  const save = (next: LocalBuilderGame) =>
    update((p) => saveGame(p, gameKey, next));
  // Fim antecipado: a prova estrutural (barata) vai em toda ação; a busca de jogadas com as mãos
  // roda no Worker depois da ação, quando o saco esvazia (efeito "ninguém tem jogada" abaixo).
  const endOpts = { dict };

  // Na vez do jogador: a mão dele ainda forma alguma palavra? (Worker; só o tabuleiro e a mão)
  const rackKey = rack.map((t) => t.id).join(",");
  useEffect(() => {
    setRackMoves(null);
    if (!mine || tutorial || s.status !== "playing") return;
    let alive = true;
    void runRackAvailability(s, rack, dict).then((a) => {
      if (!alive) return;
      setRackMoves(a);
      if (a === "impossible")
        track("builder_no_moves", {
          bag_left: s.bag.length,
          game_kind: game.kind,
        });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine, s.rev, rackKey, dict]);

  // --- dica: a melhor jogada com palavras comuns, posta no tabuleiro para o jogador confirmar ---
  const hintsUsed = game.hints ?? 0;
  const hintQuote = quoteHint({
    baseCost: economy.hint[hintsUsed],
    hintsUsedInMatch: hintsUsed,
    plus: isPlus(player),
    easyDuel: false,
    online: false,
    starterLeft: 0,
  });
  // no online contra pessoa a dica desequilibraria a disputa; no tutorial a jogada já é guiada
  const hintAllowed = !online && !tutorial;
  const askHint = async () => {
    if (!mine || hintBusy || sending || !hintAllowed) return;
    if (!hintQuote) return setMessage(BT.hintLimit);
    if (hintQuote.cost > player.coins)
      return setMessage(BT.hintNoCoins(hintQuote.cost));
    setHintBusy(true);
    setMessage("");
    const found = await runSuggest(s, rack, dict).finally(() =>
      setHintBusy(false),
    );
    track("builder_hint", {
      result: found.kind,
      cost: found.kind === "move" ? hintQuote.cost : 0,
      score: found.kind === "move" ? found.score : 0,
      game_kind: game.kind,
    });
    if (found.kind === "none") return setRackMoves("impossible");
    if (found.kind === "unknown") return setMessage(BT.hintUnknown);
    // só cobra quando há palavra para mostrar
    if (hintQuote.cost) coinSource("dica");
    update((p) => {
      const current = p.builderGames?.[gameKey] ?? game;
      return saveGame({ ...p, coins: p.coins - hintQuote.cost }, gameKey, {
        ...current,
        hints: (current.hints ?? 0) + 1,
      });
    });
    setSelected(null);
    setPending(
      Object.fromEntries(
        found.placements.map((pl) => [pl.tileId, `${pl.row},${pl.col}`]),
      ),
    );
    setHintText(BT.hintFound(found.words.join(", "), found.score));
  };
  const [hintText, setHintText] = useState("");
  // a dica some quando o jogador mexe nas peças ou a vez passa
  useEffect(() => setHintText(""), [s.rev]);

  /** Aplica o resultado de uma ação no estado oficial (e anda o tutorial). */
  const commit = (r: ActionResult, extra: Partial<LocalBuilderGame> = {}) => {
    if (!r.ok) return false;
    save({ ...game, ...extra, state: r.state });
    return true;
  };
  /** Online: manda a ação ao servidor; o estado novo chega pela assinatura. */
  const send = async (
    type: Parameters<OnlineDriver["act"]>[0],
    payload?: Parameters<OnlineDriver["act"]>[1],
  ) => {
    if (!online || sending) return false;
    setSending(true);
    const r = await online.act(type, payload).finally(() => setSending(false));
    if (!r.ok) {
      setMessage(BT.errors[r.error] ?? BT.checkLetters);
      playSfx(sound, "wrong");
      return false;
    }
    setMessage("");
    return true;
  };

  // --- ações do jogador ---
  const placeAt = (tileId: string, cell: string | null) => {
    if (!mine) return false;
    if (!cell) {
      // soltou fora do tabuleiro: volta para a mão
      if (pending[tileId]) setPending((p) => without(p, tileId));
      return pending[tileId] ? true : false;
    }
    if (s.board.tiles[cell]) return false;
    const occupant = Object.entries(pending).find(([, c]) => c === cell)?.[0];
    setPending((p) => {
      const next = { ...p, [tileId]: cell };
      // casa já tinha peça provisória: as duas trocam de lugar (ou a outra volta para a mão)
      if (occupant && occupant !== tileId) {
        if (p[tileId]) next[occupant] = p[tileId];
        else delete next[occupant];
      }
      return next;
    });
    setSelected(null);
    playSfx(sound, "place");
    return true;
  };
  const letterDrag = useLetterDrag((tileId, cell) => placeAt(tileId, cell));
  const tapCell = (cell: string) => {
    if (!mine) return;
    const here = Object.entries(pending).find(([, c]) => c === cell)?.[0];
    if (here && !selected) {
      setPending((p) => without(p, here));
      playSfx(sound, "remove");
      return;
    }
    if (selected) placeAt(selected, cell);
  };
  const tapRack = (id: string) =>
    setSelected((cur) => (cur === id ? null : id));
  const confirmMove = async () => {
    if (online) {
      // prévia local já conferiu; a validação definitiva é no servidor
      if (await send("play", { placements })) {
        playSfx(sound, "word");
        buzz(fx, "word");
        setPending({});
      }
      return;
    }
    const r = play(s, me, placements, dict, endOpts);
    if (!r.ok) {
      setMessage(BT.errors[r.error] ?? BT.checkLetters);
      playSfx(sound, "wrong");
      buzz(fx, "wrong");
      return;
    }
    playSfx(sound, "word");
    buzz(fx, "word");
    setPending({});
    setMessage("");
    track("builder_move", {
      score: r.analysis?.score ?? 0,
      words: r.analysis?.words.length ?? 0,
    });
    commit(
      r,
      tutorial ? { tutorialStep: step <= 1 ? 2 : step === 3 ? 4 : step } : {},
    );
  };
  const doPass = () => setAsking("pass");
  const passNow = () => {
    setPending({});
    if (online) void send("pass");
    else commit(pass(s, me, endOpts));
    playSfx(sound, "pass");
  };
  const doResign = () => setAsking("resign");
  const resignNow = () => {
    if (online) void send("resign");
    else commit(resign(s, me));
  };
  const doExchange = async () => {
    if (!exchanging) return;
    if (online) {
      if (await send("exchange", { tileIds: exchanging })) {
        setExchanging(null);
        setPending({});
        playSfx(sound, "swap");
      }
      return;
    }
    const r = exchange(s, me, exchanging, endOpts);
    if (!r.ok) {
      setMessage(BT.errors[r.error]);
      return;
    }
    setExchanging(null);
    setPending({});
    playSfx(sound, "swap");
    commit(r);
  };

  // --- vez do rival (bot local): só a visão dele, mesmo motor de validação ---
  const botBusy = useRef(-1);
  useEffect(() => {
    if (online || s.status !== "playing" || solo || s.turn === me) return;
    if (botBusy.current === s.rev) return;
    botBusy.current = s.rev;
    setThinking(true);
    const started = Date.now();
    const scripted =
      tutorial && step === 2 ? tutorialBotMove(lang, s.racks[s.turn]) : null;
    const view = {
      board: s.board,
      rack: s.racks[s.turn],
      bagCount: s.bag.length,
      config: s.config,
    };
    const decide = scripted
      ? Promise.resolve({
          kind: "play" as const,
          placements: scripted,
          score: 0,
        })
      : runBot(view, dict, s.seed, `bot:${s.rev}`);
    let alive = true;
    void decide.then((act) => {
      const wait = Math.max(0, BOT_THINK_MS - (Date.now() - started));
      window.setTimeout(() => {
        if (!alive) return;
        const p = s.turn;
        let r =
          act.kind === "play"
            ? play(s, p, act.placements, dict, endOpts)
            : act.kind === "exchange"
              ? exchange(s, p, act.tileIds, endOpts)
              : pass(s, p, endOpts);
        if (!r.ok) r = pass(s, p, endOpts);
        setThinking(false);
        playSfx(sound, act.kind === "play" ? "botMove" : "botPass");
        commit(r, tutorial && step === 2 ? { tutorialStep: 3 } : {});
      }, wait);
    });
    return () => {
      alive = false;
      botBusy.current = -1;
      setThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.rev, s.status]);

  // --- relógio da vez (Casual com relógio): tempo esgotado conta como passar ---
  useEffect(() => {
    if (online || !mine || !s.config.turnSeconds) return;
    const id = window.setTimeout(() => {
      setPending({});
      commit(timeoutPass(s, me, endOpts));
    }, s.config.turnSeconds * 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.rev, mine]);

  // --- dicionário mais novo numa partida local já começada: passa a valer a partir daqui ---
  useEffect(() => {
    if (online || s.dictVersion === dict.version) return;
    save({ ...game, state: { ...s, dictVersion: dict.version } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dict.version]);

  // --- fim antecipado: ao reabrir (prova estrutural) e, a cada vez, a busca de jogadas com as mãos
  // e as letras que sobram, no
  // Worker. Só a partida local decide aqui; no online quem decide é o servidor. ---
  useEffect(() => {
    if (online || s.status !== "playing") return;
    const done = checkEnd(s, endOpts);
    if (done) {
      save({ ...game, state: done });
      return;
    }
    if (thinking) return;
    let alive = true;
    void runNobodyCanPlay(s, dict).then((blocked) => {
      if (!alive || !blocked) return;
      const end = checkEnd(s, { nobodyCanPlay: () => true });
      if (end) save({ ...game, state: end });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.rev, s.status]);

  // --- fase final: aviso curto, uma vez por partida ---
  useEffect(() => {
    if (!s.finalPhase || game.finalAnnounced || s.status !== "playing") return;
    if (online) {
      // online: lembra neste aparelho (o aviso não é estado da partida)
      const k = `wq-final-${online.key}`;
      try {
        if (localStorage.getItem(k)) return;
        localStorage.setItem(k, "1");
      } catch {
        /* sem localStorage: mostra mesmo assim */
      }
    } else save({ ...game, finalAnnounced: true });
    setFinalNotice(true);
    const id = window.setTimeout(() => setFinalNotice(false), 1800);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.finalPhase]);

  // --- fim: paga uma vez só (settled no mesmo update) ---
  const pay = online
    ? { coins: online.pay?.coins ?? 0, stars: 0, record: false }
    : settlementOf(game, player);
  useEffect(() => {
    if (online) {
      if (s.status !== "finished") return;
      const out = outcomeOf(s, me);
      if (out === "win") void celebrate(fx);
      playSfx(sound, out === "loss" ? "lose" : out === "draw" ? "draw" : "win");
      return;
    }
    if (s.status !== "finished" || game.settled) return;
    const out = outcomeOf(s, me);
    if (pay.coins > 0) coinSource("partida");
    update((p) => settleGame(p, gameKey));
    track("builder_end", {
      game_kind: game.kind,
      outcome: out,
      end_reason: s.endReason ?? "",
      score: s.scores[me],
      // balanceamento: tamanho do tabuleiro × peças (endgame.ts endSummary)
      size: s.config.boardSize,
      tiles: s.config.totalTiles,
      tiles_used: s.summary?.tilesUsed ?? 0,
      bag_left: s.summary?.bagLeft ?? 0,
      empty_cells: s.summary?.emptyCells ?? 0,
      fill_pct: s.summary?.fillPct ?? 0,
      turns: s.summary?.turns ?? 0,
      scoreless_turns: s.summary?.scorelessTurns ?? 0,
    });
    if (out === "win" || (out === "solo" && pay.record)) void celebrate(fx);
    playSfx(sound, out === "loss" ? "lose" : out === "draw" ? "draw" : "win");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.status]);

  const rackTiles = order
    .map((id) => byId.get(id))
    .filter((t): t is Tile => !!t && !pending[t.id]);
  const canConfirm = mine && !!analysis && !analysis.error && !sending;

  // --- tutorial guiado, no formato das Palavras Cruzadas (TutorialCoach): tela escura, só as
  // casas da palavra e as letras livres, mãozinha na próxima letra e, completa, no ✓ ---
  const guideWord = tutorial ? tutorialGuide(lang, step) : null;
  const guide: GuidedState | undefined = guideWord
    ? (() => {
        const cells = guideWord.cells;
        const filled = cells.filter(
          (c) => pendingByCell[c.key]?.letter === c.letter,
        ).length;
        return {
          wordId: guideWord.word,
          cells,
          filled,
          missing: cells.length - filled,
          next: cells.find(
            (c) => !pendingByCell[c.key] && !s.board.tiles[c.key],
          ),
          complete: filled === cells.length,
          confirmed: false,
        };
      })()
    : undefined;
  // a mão ainda tem as letras da palavra (senão o tutorial volta ao texto simples)
  const guideUsable =
    !!guideWord &&
    (() => {
      const bank = rack.map((t) => t.letter);
      return guideWord.cells.every((c) => {
        const i = bank.indexOf(c.letter);
        if (i < 0) return false;
        bank.splice(i, 1);
        return true;
      });
    })();
  const coachOn =
    !!guide &&
    guideUsable &&
    mine &&
    s.status === "playing" &&
    !exchanging &&
    !sending;
  // Primeiro passo de cada palavra: a letra do tabuleiro em que ela se apoia (como a pista).
  const [introSeen, setIntroSeen] = useState(0);
  const anchorLetter = guideWord
    ? (s.board.tiles[guideWord.anchor]?.letter ?? "")
    : "";
  // A faixa "4/4" some no "Entendi"; a partida do tutorial continua até o saco esvaziar.
  const [tipClosed, setTipClosed] = useState(false);
  const rivalName = online?.rival.name ?? rival.name;
  const turnText = solo
    ? BT.soloTurn
    : s.status !== "playing"
      ? ""
      : mine
        ? BT.yourTurn
        : thinking
          ? BT.rivalThinking(rivalName)
          : BT.rivalTurn(rivalName);
  const last = s.lastMove && s.lastMove.player !== me ? s.lastMove : null;
  const lastText = last
    ? last.kind === "play"
      ? BT.lastMove(
          rivalName,
          (last.words ?? []).map((w) => w.text).join(", "),
          last.score,
        ) // o total já inclui o combo: na faixa fica curto, como "Bolota: SOL +4"
      : last.kind === "exchange"
        ? BT.lastExchange(rivalName, last.count ?? 0)
        : BT.lastPass(rivalName)
    : "";
  const tutText = tutorial
    ? step <= 1
      ? `${BT.tut1} ${BT.tut1b(tutorialWords(lang)[0])}`
      : step === 2
        ? BT.tut2
        : step === 3
          ? `${BT.tut3} ${BT.tut4}`
          : s.status === "finished"
            ? BT.tut5
            : BT.tut4
    : "";
  // --- faixa de informações (uma linha): jogada do rival | palavras | pontos, ou a dica do tutorial ---
  const preview = message ? (
    <p className="wb-preview bad">
      <span>{message}</span>
    </p>
  ) : hintBusy ? (
    <p className="wb-preview idle" role="status">
      <span>{BT.hintSearching}</span>
    </p>
  ) : rackMoves === "impossible" && !placements.length ? (
    <p className="wb-preview bad wb-no-moves" role="status">
      <span>{canExchange(s, 1) ? BT.noMovesExchange : BT.noMovesPass}</span>
    </p>
  ) : placements.length || (!tutorial && !lastText && mine) ? (
    // a dica de como jogar só aparece quando não há outra coisa para dizer
    <MovePreview analysis={analysis} count={placements.length} />
  ) : null;
  // tutorial: nas jogadas guiadas fala o balão (TutorialCoach); entre elas, a faixa "n/4" das
  // Palavras Cruzadas (a prévia da jogada tem prioridade); sem as letras da palavra, o texto de antes
  const tutorialTip =
    !tutorial || coachOn || placements.length || message ? null : step >= 4 ? (
      !tipClosed && (
        <div className="tutorial-tip wb-tip" role="note">
          <b>4/4</b>
          <span>{BT.tipLimited}</span>
          <button type="button" onClick={() => setTipClosed(true)}>
            {BT.tipGotIt}
          </button>
        </div>
      )
    ) : (
      <div className="tutorial-tip wb-tip" role="note">
        <b>{!mine || step === 2 ? 2 : step <= 1 ? 1 : 3}/4</b>
        <span>{!mine || step === 2 ? BT.tipRival : tutText}</span>
        <button type="button" onClick={skipTutorial}>
          {BT.tipSkip}
        </button>
      </div>
    );
  const infoLine = tutorialTip || (
    <>
      {/* montando uma jogada, a faixa é dela: a jogada do rival sai para os pontos caberem */}
      {mine && lastText && !placements.length && (
        <span className="wb-last">{lastText}</span>
      )}
      {preview}
      {!mine && !preview && <span className="wb-turn">{turnText}</span>}
    </>
  );
  const outcome = outcomeOf(s, me);
  const result = outcome === "solo" ? "win" : outcome;
  const backTo =
    online?.backTo ?? (game.kind === "adventure" ? "/" : "/casual");
  const nextLevel =
    game.kind === "adventure" && outcome === "win" && level
      ? builderLevels().find((l) => l.number === level.number + 1)
      : undefined;
  const endText = {
    bag: BT.endBag,
    scoreless: BT.endScoreless,
    board_full: BT.endFull,
    board_blocked: BT.endBlocked,
    no_moves: BT.endNoMoves,
    resign: BT.endResign,
    timeout: BT.endTimeout,
  }[s.endReason ?? "bag"];
  const myStats = s.stats[me];
  const rivalStats = s.stats[1 - me];

  return (
    <div
      className={`puzzle-page wb-page ${player.highContrast ? "high-contrast" : ""}`}
      data-tutorial-step={tutorial ? step : undefined}
    >
      <section className="puzzle-status" aria-label={BT.mode}>
        <div className="puzzle-top">
          <Link className="round-button" aria-label={MT.back} to={backTo}>
            <ArrowLeft />
          </Link>
          <div>
            <span className="eyebrow wb-mode-badge">
              {BT.modeBadge}
              {!solo &&
                ` · ${BT.levels[s.config.difficulty] ?? ""}`.toUpperCase()}
            </span>
            <h2>
              {level && world
                ? BT.stageTitle(world.nome, level.step)
                : tutorial
                  ? BT.mode
                  : `${s.config.boardSize}×${s.config.boardSize} · ${BT.presetTiles(s.config.totalTiles)}`}
            </h2>
          </div>
          {s.status === "playing" && !tutorial ? (
            <button
              type="button"
              className="round-button wb-resign"
              aria-label={BT.resign}
              onClick={doResign}
            >
              <Flag />
            </button>
          ) : (
            <span className="pill words-pill" aria-hidden="true">
              {myStats.words}
              <small>{BT.wordsMade}</small>
            </span>
          )}
        </div>
        {solo ? (
          <div className="wb-solo-score" aria-live="polite">
            <OpponentPortrait
              opponent={avatarOf(player.avatar)}
              mood="neutral"
              moodKey={0}
              size={38}
              animate={fx}
            />
            <strong>{s.scores[0]}</strong>
            <small>
              {BT.soloBest(
                Math.max(player.builderStats?.bestScore ?? 0, s.scores[0]),
              )}
            </small>
          </div>
        ) : (
          <VersusPanel
            player={{
              face: avatarOf(player.avatar),
              name: player.name || MT.you,
              score: s.scores[me],
              mood: "neutral",
              moodKey: 0,
              frame: currentFrame(player),
            }}
            rival={{
              face: rival,
              name: rivalName,
              score: s.scores[1 - me],
              mood: thinking ? "thinking" : "neutral",
              moodKey: s.rev,
              frame: online?.rival.frame,
            }}
            turn={s.turn === me ? "p" : "ai"}
            finished={s.status === "finished"}
            animate={fx}
            clock={
              mine && s.config.turnSeconds
                ? { seconds: s.config.turnSeconds, key: `${gameKey}:${s.rev}` }
                : undefined
            }
          />
        )}
        <BagMeter
          left={s.bag.length}
          total={s.config.totalTiles}
          finalPhase={s.finalPhase}
        />
      </section>
      <div className="board-card wb-card" data-board={boardId}>
        <BuilderBoard
          board={s.board}
          me={me}
          pending={pendingByCell}
          lastCells={mine && last?.cells ? last.cells : []}
          validCells={validCells}
          invalidCells={invalidCells}
          hints={hints}
          mine={mine}
          selected={selected}
          letterDrag={letterDrag}
          onCellTap={tapCell}
          boardFrame={boardId ? boardArt(boardId) : undefined}
        />
        {finalNotice && (
          <motion.div
            className="wb-final"
            role="status"
            initial={fx ? { scale: 0.7, opacity: 0 } : false}
            animate={{ scale: 1, opacity: 1 }}
          >
            <b>{BT.finalTitle}</b>
            <span>{BT.finalText}</span>
          </motion.div>
        )}
      </div>
      {s.status === "playing" ? (
        <>
          {/* Faixa de informações numa linha só, de altura fixa (builder.css), como na referência:
              "Bolota: SOL +4 | MEL FE | +17 · combo +5". A vez fica no placar; aqui ela só aparece
              quando não há outra coisa para dizer (ex.: o rival pensando). */}
          <section className="selected-word wb-info" aria-label={turnText}>
            <div className="wb-info-line">{infoLine}</div>
            {/* a dica aparece na faixa como a prévia (chips + pontos); a frase fica para o leitor de tela */}
            {hintText && placements.length > 0 && (
              <span className="sr-only wb-hint-text" role="status">
                {hintText}
              </span>
            )}
          </section>
          <div className="bank-row">
            <div
              className="letter-bank wb-rack"
              role="group"
              aria-label={BT.rack}
            >
              {rackTiles.map((t) => (
                <motion.button
                  {...letterDrag.bind(t.id, t.letter)}
                  key={t.id}
                  data-tile={t.id}
                  type="button"
                  className={`${selected === t.id ? "wb-selected" : ""} ${letterDrag.drag?.tileId === t.id ? "drag-source" : ""}`}
                  disabled={!mine}
                  draggable={false}
                  whileTap={fx ? { scale: 1.07, y: -4 } : undefined}
                  aria-pressed={selected === t.id}
                  aria-label={t.letter}
                  onClick={(event) => {
                    if (letterDrag.clickAllowed(event.detail === 0))
                      tapRack(t.id);
                  }}
                >
                  {t.letter}
                  <small>{t.points}</small>
                </motion.button>
              ))}
            </div>
          </div>
          <div className="puzzle-tools wb-tools">
            <button
              type="button"
              className={
                rackMoves === "impossible" && canExchange(s, 1)
                  ? "wb-nudge"
                  : undefined
              }
              disabled={!mine || tutorial || !canExchange(s, 1)}
              title={!canExchange(s, 1) ? BT.errors.bag_too_small : undefined}
              onClick={() => setExchanging([])}
              aria-label={BT.exchange}
            >
              <Repeat />
              {BT.exchange}
            </button>
            {/* como nas Palavras Cruzadas: sem peça posta, o botão do meio passa a vez */}
            <motion.button
              type="button"
              className={`confirm-button ${placements.length ? "" : "is-pass"} ${
                !placements.length &&
                rackMoves === "impossible" &&
                !canExchange(s, 1)
                  ? "wb-nudge"
                  : ""
              }`}
              disabled={
                placements.length ? !canConfirm : !mine || tutorial || sending
              }
              onClick={placements.length ? confirmMove : doPass}
              whileTap={fx ? { scale: 0.94 } : undefined}
              aria-label={placements.length ? BT.confirm : BT.pass}
            >
              {placements.length ? <Check /> : <SkipForward />}
              <small>{placements.length ? BT.confirm : BT.pass}</small>
            </motion.button>
            <button
              type="button"
              disabled={
                !mine || !hintAllowed || hintBusy || sending || !hintQuote
              }
              onClick={() => void askHint()}
              aria-label={BT.hint}
              title={hintQuote ? BT.hintLabel(hintQuote.cost) : BT.hintLimit}
              data-hint-button=""
            >
              <Lightbulb />
              {BT.hint}{" "}
              {hintQuote &&
                (hintQuote.cost ? (
                  <span>{hintQuote.cost} ◉</span>
                ) : (
                  <span className="plus-free">{BT.hintFree}</span>
                ))}
            </button>
          </div>
        </>
      ) : (
        <section className="selected-word wb-info">
          {tutorial && <p className="wb-tutorial step-5">{BT.tut5}</p>}
          <div className="result-sheet-space" aria-hidden="true" />
        </section>
      )}
      {coachOn && guide && guideWord && (
        <TutorialCoach
          guide={guide}
          word={guideWord.word}
          clue=""
          clueSeen={introSeen === step}
          onClueSeen={() => setIntroSeen(step)}
          rack={rackTiles}
          gained={
            guide.complete && analysis && !analysis.error
              ? analysis.score
              : undefined
          }
          animated={fx}
          pressing={letterDrag.pressing}
          onSkip={skipTutorial}
          // o gesto do Construtor: a letra e depois a casa (a mão vai para a casa com a letra certa na mão)
          handOnCell={
            !!guide.next &&
            !!selected &&
            byId.get(selected)?.letter === guide.next.letter
          }
          introTarget={`.board [data-cell="${guideWord.anchor}"]`}
          extraCells={[guideWord.anchor]}
          copy={
            step <= 1
              ? {
                  introTitle: BT.coachIntroTitle(anchorLetter),
                  word: (
                    <>
                      {BT.coachTapBefore}
                      <strong>{guideWord.word}</strong>
                      {BT.coachEnd}
                    </>
                  ),
                  intro: (
                    <>
                      {BT.coachIntroBefore}
                      <strong>{guideWord.word}</strong>
                      {BT.coachEnd}
                    </>
                  ),
                }
              : {
                  introTitle: BT.coachRivalTitle,
                  intro: (
                    <>
                      {BT.coachRivalBefore(anchorLetter)}
                      <strong>{guideWord.word}</strong>
                      {BT.coachEnd}
                    </>
                  ),
                  wordTitle: BT.coachSpecialTitle,
                  word: (
                    <>
                      {BT.coachTapBefore}
                      <strong>{guideWord.word}</strong>
                      {BT.coachSpecialAfter}
                    </>
                  ),
                }
          }
        />
      )}
      {asking && (
        <ConfirmDialog
          title={asking === "pass" ? BT.passAsk : BT.resignAsk}
          yes={asking === "pass" ? BT.pass : BT.resign}
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            if (asking === "pass") passNow();
            else resignNow();
          }}
        />
      )}
      {exchanging && (
        <ExchangeDialog
          rack={rack}
          selected={exchanging}
          bagCount={s.bag.length}
          animated={fx}
          onToggle={(id) =>
            setExchanging((x) =>
              x!.includes(id) ? x!.filter((y) => y !== id) : [...x!, id],
            )
          }
          onCancel={() => setExchanging(null)}
          onConfirm={doExchange}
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
      {s.status === "finished" && (
        <ResultSheet
          key={`${gameKey}:${s.rev}`}
          result={result}
          playerName={player.name.trim() || MT.you}
          playerFace={avatarOf(player.avatar)}
          rival={solo ? { ...rival, name: BT.solo } : rival}
          mood="neutral"
          moodKey={0}
          scores={{ p: s.scores[me], ai: solo ? 0 : s.scores[1 - me] }}
          coins={pay.coins}
          stars={pay.stars}
          nextTo={
            tutorial
              ? tutorialNext
              : nextLevel
                ? `/construtor/${encodeURIComponent(`adv:${nextLevel.id}`)}`
                : undefined
          }
          nextLabel={tutorial ? BT.tutNext : undefined}
          nextRival={
            nextLevel ? opponentById(nextLevel.opponent)?.name : undefined
          }
          nextRivalId={nextLevel?.opponent}
          daily={false}
          casual={false}
          online={!!online}
          backTo={backTo}
          enabled={fx}
          onNext={() => {}}
          onReplay={() => {
            update((p) => {
              const games = { ...p.builderGames };
              delete games[gameKey];
              return { ...p, builderGames: games };
            });
          }}
          onCollapse={() => setResultOpen(false)}
          extra={
            <>
              {tutorial && <p className="wb-tutorial-note">{BT.tut5}</p>}
              <p className="wb-end-reason" role="status">
                {endText}
                {solo && (
                  <small>
                    {pay.record ? BT.soloRecord : BT.soloDone(s.scores[0])}
                  </small>
                )}
              </p>
              <dl className={`wb-result-stats ${resultOpen ? "" : "hidden"}`}>
                <div>
                  <dt>{BT.wordsMade}</dt>
                  <dd>
                    {myStats.words}
                    {!solo && ` × ${rivalStats.words}`}
                  </dd>
                </div>
                <div>
                  <dt>{BT.longest}</dt>
                  <dd>
                    {longest(
                      myStats.longestWord,
                      solo ? "" : rivalStats.longestWord,
                    ) || "—"}
                  </dd>
                </div>
                <div>
                  <dt>{BT.bestWord}</dt>
                  <dd>{bestOf(s.stats) ?? "—"}</dd>
                </div>
              </dl>
            </>
          }
        />
      )}
    </div>
  );
}

const without = (o: Record<string, string>, k: string) => {
  const next = { ...o };
  delete next[k];
  return next;
};
const longest = (a: string, b: string) => (b.length > a.length ? b : a);
const bestOf = (
  stats: { bestWord: { text: string; score: number } | null }[],
) => {
  const best = stats
    .map((x) => x.bestWord)
    .filter((w): w is { text: string; score: number } => !!w)
    .sort((a, b) => b.score - a.score)[0];
  return best ? `${best.text} (+${best.score})` : null;
};

/** Níveis de dificuldade, para os formulários. */
export const BOT_LEVEL_LIST = BOT_LEVELS;
