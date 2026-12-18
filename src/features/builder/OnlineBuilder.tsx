/**
 * Duelo online do Construtor de Palavras: a busca (mesmo idioma e mesmo tipo de partida, nunca
 * modalidades misturadas), a sala de um convite e a partida em si (a tela da partida offline, com
 * as ações indo para as Cloud Functions). Reabrir o app, trocar de aparelho ou cair a conexão volta
 * exatamente ao estado do servidor. O prêmio vem do servidor e é resgatado uma vez só.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ONLINE_PRESETS } from "../../game/builder/config";
import type {
  BuilderLang,
  BuilderState,
  PresetId,
  Tile,
} from "../../game/builder/types";
import type { LocalBuilderGame } from "../../game/builder/progress";
import { addToStats } from "../../game/builder/progress";
import { fakeSeat, searchWait } from "../../game/matchmaking";
import { rivalProfile, withMatch } from "../../game/online";
import { addLeagueXp } from "../../game/league";
import type { FrameId } from "../../game/frames";
import { lang as currentLang } from "../../i18n";
import { BT } from "../../i18n/builder";
import { useAnimationPrefs } from "../../animations/hooks/useAnimationPrefs";
import { usePlayer } from "../../stores/player";
import { builderEnabled } from "../../services/featureFlags";
import { firebaseUid } from "../../services/firebaseUser";
import { coinSource } from "../../services/coinFlow";
import { setUserProperty, track } from "../../services/telemetry";
import { enableDuelPush } from "../../services/push";
import {
  actBuilder,
  cancelBuilderGame,
  claimBuilder,
  findBuilderGame,
  joinBuilderGame,
  newId,
  watchBuilderPublic,
  watchBuilderRack,
  type PublicGame,
} from "../../services/builderOnline";
import type { Player } from "../../services/repository";
import { MatchView } from "./BuilderPage";
import { DictionaryGate } from "./DictionaryGate";
import { useTutorialGate } from "./tutorialGate";
import { customGame, gamePath, saveGame } from "./localGames";
import { onlineConfig } from "./onlineConfig";
import { useBuilderDictionary } from "./useBuilderDictionary";

const seatOf = (p: Player) => ({
  name: p.name.trim() || "?",
  avatar: p.avatar,
  frame: p.frame,
});

/** Busca de oponente do Construtor: `/construtor/online/buscar?tipo=normal`. */
export function BuilderSearch() {
  const [params] = useSearchParams();
  const preset = (
    ONLINE_PRESETS.includes(params.get("tipo") as PresetId)
      ? params.get("tipo")
      : "normal"
  ) as PresetId;
  const lang = currentLang() as BuilderLang;
  const navigate = useNavigate();
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const { status, retry } = useBuilderDictionary(lang);
  const [error, setError] = useState("");
  const started = useRef(false);
  const gate = useTutorialGate();
  useEffect(() => {
    // primeira vez: o tutorial vem antes da busca (não abre sala no servidor à toa)
    if (gate || status.state !== "ready" || started.current) return;
    started.current = true;
    let alive = true;
    let code = "";
    const stops: (() => void)[] = [];
    const dict = status.dict;
    void (async () => {
      try {
        track("builder_search", { preset });
        // Partida do Construtor online é por turnos: pede a permissão de avisos se ainda não foi dada.
        void enableDuelPush({ ask: true, from: "construtor" }).catch(() => {});
        setUserProperty("builder_player", "sim");
        const found = await findBuilderGame(lang, preset, seatOf(player));
        code = found.code;
        update((p) => withMatch(p, found.code));
        if (found.joined)
          return navigate(`/construtor/online/${found.code}`, {
            replace: true,
          });
        // esperando alguém: com a sala viva por alguns segundos; sem ninguém, joga contra o bot
        stops.push(
          watchBuilderPublic(found.code, (g) => {
            if (alive && g?.meta.status === "playing")
              navigate(`/construtor/online/${found.code}`, { replace: true });
          }),
        );
        window.setTimeout(async () => {
          if (!alive) return;
          try {
            await cancelBuilderGame(found.code, lang, preset);
          } catch {
            // alguém entrou no último instante: a partida é de verdade
            return navigate(`/construtor/online/${found.code}`, {
              replace: true,
            });
          }
          if (!alive) return;
          const seat = fakeSeat(lang, {
            name: player.name,
            avatar: player.avatar,
          });
          const key = `bot:${found.code}`;
          const game: LocalBuilderGame = {
            ...customGame(
              "online-bot",
              onlineConfig(lang, preset),
              dict.version,
              { preset },
            ),
            rivalSeat: { name: seat.name, avatar: seat.avatar },
          };
          update((p) => saveGame(p, key, game));
          track("builder_search_bot", { preset });
          navigate(gamePath(key), { replace: true });
        }, searchWait());
      } catch (e) {
        if (alive) setError(String((e as Error).message ?? e));
      }
    })();
    return () => {
      alive = false;
      stops.forEach((s) => s());
      // saiu da busca: a sala que ainda espera é cancelada (o lobby não fica com sala morta)
      if (code) void cancelBuilderGame(code, lang, preset).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.state]);
  if (!builderEnabled()) return <Navigate to="/online" replace />;
  if (gate) return gate;
  if (status.state !== "ready")
    return <DictionaryGate status={status} onRetry={retry} />;
  return (
    <div className="wb-gate" role="status" aria-live="polite">
      <p>{error ? BT.dictError : `${BT.mode} · ${BT.presets[preset]}`}</p>
      {!error && <span className="online-search-dots" aria-hidden="true" />}
      <Link className="button" to="/">
        {BT.cancel}
      </Link>
    </div>
  );
}

/** Partida online (ou sala de convite) do Construtor: `/construtor/online/<código>`. */
export function BuilderOnlineGame() {
  const { code = "" } = useParams();
  const lang = currentLang() as BuilderLang;
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const prefs = useAnimationPrefs();
  const [uid, setUid] = useState<string | null>(null);
  const [pub, setPub] = useState<PublicGame | null | undefined>(undefined);
  const [mine, setMine] = useState<{
    rack: Tile[];
    seq: number;
    index: number;
  } | null>(null);
  const [joinError, setJoinError] = useState("");
  const [pay, setPay] = useState<{ coins: number; xp: number } | null>(null);
  const { status, retry } = useBuilderDictionary(
    pub?.meta.lang ?? lang,
    pub?.dictVersion,
  );
  useEffect(() => {
    let alive = true;
    const stops: (() => void)[] = [];
    void firebaseUid().then((id) => {
      if (!alive) return;
      setUid(id);
      stops.push(watchBuilderPublic(code, (g) => alive && setPub(g)));
      stops.push(watchBuilderRack(code, id, (r) => alive && setMine(r)));
    });
    return () => {
      alive = false;
      stops.forEach((s) => s());
    };
  }, [code]);
  // Sem acesso ao público: ainda não é jogador desta sala (convite) → entra.
  const tried = useRef(false);
  useEffect(() => {
    if (pub !== null || !uid || tried.current) return;
    tried.current = true;
    void joinBuilderGame(code, seatOf(player))
      .then(() => update((p) => withMatch(p, code)))
      .catch((e: unknown) => setJoinError(String((e as Error).message ?? e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pub, uid]);

  // Prêmio: resgate idempotente (claimId salvo ANTES de chamar; refeito se o app fechar no meio).
  const finished =
    pub?.meta.status === "finished" || pub?.status === "finished";
  useEffect(() => {
    if (!finished || !uid || !pub || !mine) return;
    if (player.builderCredited?.[code]) return;
    const claimId = player.builderPendingClaims?.[code] ?? newId();
    if (!player.builderPendingClaims?.[code])
      update((p) => ({
        ...p,
        builderPendingClaims: { ...p.builderPendingClaims, [code]: claimId },
      }));
    void claimBuilder(code, claimId)
      .then((r) => {
        setPay({ coins: r.coins, xp: r.xp });
        if (r.coins > 0) coinSource("online");
        update((p) => {
          if (p.builderCredited?.[code]) return p;
          const pending = { ...p.builderPendingClaims };
          delete pending[code];
          const view = viewState(pub, mine);
          return addLeagueXp(
            {
              ...p,
              coins: p.coins + r.coins,
              builderCredited: { ...p.builderCredited, [code]: true },
              builderPendingClaims: pending,
              builderStats: addToStats(p.builderStats, view, mine.index),
            },
            r.xp,
          );
        });
        track("builder_online_end", {
          outcome: r.outcome,
          preset: pub.meta.preset,
        });
      })
      .catch(() => {
        /* sem internet: o claimId fica guardado e o resgate é refeito depois */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, uid, mine?.index]);

  const view = useMemo(
    () => (pub && mine ? viewState(pub, mine) : null),
    [pub, mine],
  );
  if (!builderEnabled()) return <Navigate to="/online" replace />;
  if (joinError && !pub)
    return (
      <div className="wb-gate error" role="alert">
        <p>{BT.errors.finished}</p>
        <Link className="button primary" to="/online">
          {BT.cancel}
        </Link>
      </div>
    );
  if (!pub || !mine || !view || !uid)
    return <div className="wb-loading">{BT.dictLoading}</div>;
  if (pub.meta.status === "waiting" || pub.meta.status === "abandoned")
    return (
      <div className="wb-gate" role="status">
        <p>
          {pub.meta.status === "waiting"
            ? `${BT.mode} · ${BT.presets[pub.meta.preset]}`
            : BT.errors.finished}
        </p>
        <Link className="button" to="/online">
          {BT.cancel}
        </Link>
      </div>
    );
  if (status.state !== "ready")
    return <DictionaryGate status={status} onRetry={retry} />;
  const rivalSeat = mine.index === 0 ? pub.meta.host : pub.meta.guest;
  const game: LocalBuilderGame = {
    kind: "online",
    me: mine.index,
    createdAt: 0,
    state: view,
  };
  return (
    <MatchView
      gameKey={`online:${code}`}
      game={game}
      dict={status.dict}
      lang={pub.meta.lang}
      fx={prefs.enabled}
      sound={player.sound}
      online={{
        key: code,
        backTo: "/online",
        pay,
        rival: {
          face: rivalProfile(rivalSeat ? { ...rivalSeat } : undefined),
          name: rivalSeat?.name ?? "?",
          frame: rivalSeat?.frame as FrameId | undefined,
        },
        act: (type, payload) =>
          actBuilder({
            code,
            type,
            moveId: newId(),
            expectedRev: pub.rev,
            seq: mine.seq + 1,
            ...payload,
          }),
      }}
    />
  );
}

/**
 * O estado que a tela usa, montado só com o que o jogador pode ver: o tabuleiro e o placar
 * públicos, a própria mão e só a CONTAGEM do saco e da mão do rival.
 */
export function viewState(
  pub: PublicGame,
  mine: { rack: Tile[]; index: number },
): BuilderState {
  const hidden: Tile = { id: "?", letter: "?", points: 0 };
  const racks: Tile[][] = pub.rackCounts.map((n, i) =>
    i === mine.index ? mine.rack : Array(n).fill(hidden),
  );
  return {
    config: pub.config,
    board: pub.board,
    bag: Array(pub.bagCount).fill(hidden),
    racks,
    scores: pub.scores,
    stats: pub.stats,
    turn: pub.turn,
    turnNumber: pub.turnNumber,
    rev: pub.rev,
    scorelessTurns: pub.scorelessTurns,
    finalPhase: pub.finalPhase,
    finalTurnsLeft: pub.finalTurnsLeft,
    status: pub.status,
    winner: pub.winner,
    endReason: pub.endReason,
    lastMove: pub.lastMove,
    seed: "",
    shuffles: 0,
    dictVersion: pub.dictVersion,
  };
}
