import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Clock3, Trophy, X } from "lucide-react";
import { motion } from "motion/react";
import { create } from "zustand";
import { CoinIcon } from "../components/CoinIcon";
import { FramedAvatar } from "../components/FrameArt";
import { avatarOf } from "../game/avatars";
import {
  closeAt,
  DAILY_PRIZES,
  DAILY_TOP,
  awaitingChoice,
  dailyRecord,
  isRankedSeed,
  rankOf,
  type DailyRankRecord,
  type DailyResult,
} from "../game/dailyRank";
import { isFrameId } from "../game/frames";
import { rewardOf } from "../game/loginReward";
import { today } from "../data/catalog";
import { CLARITY_MASK } from "../services/clarity";
import {
  chooseDailyRank,
  dailyRankAvailable,
  dailyRankBackend,
  finishDailyRank,
  rankLang,
  reportStartFailure,
  startDailyRank,
  syncDailyRank,
  type DailyRankEntry,
  type RankDeps,
} from "../services/dailyRank";
import { buzz } from "../services/haptics";
import { isIos } from "../services/ios";
import { onlineAvailable } from "../services/online";
import type { Player } from "../services/repository";
import { playSfx } from "../services/sound";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { useLeague } from "./League";
import { shownName } from "./playerSafety";
import { playerT } from "../i18n/player";
import { dailyRankT as t } from "../i18n/screens";

/**
 * Ranking do desafio diário (aprovado pelo dono em 15/12/2026): o cartão da tela do diário com o
 * pódio do dia, a lista completa, o aviso no fim da partida e a janela do prêmio de ontem.
 * Regras: functions/dailyRank.js (servidor) e game/dailyRank.ts (aparelho).
 */

type Status = "idle" | "loading" | "ready" | "offline";
interface DailyRankStore {
  status: Status;
  /** Data lida (o ranking muda de dia sozinho). */
  date?: string;
  me?: string;
  top: DailyRankEntry[];
  size: number;
  /** Posição do jogador agora, se ele entrou no ranking do dia. */
  myRank?: number;
  /** Enviando os pontos da partida que acabou. */
  sending: boolean;
  /** Resultado de um dia fechado que acabou de ser pago (abre a janela do prêmio). */
  result?: { date: string; result: DailyResult };
  set: (patch: Partial<DailyRankStore>) => void;
}
export const useDailyRank = create<DailyRankStore>((set) => ({
  status: "idle",
  top: [],
  size: 0,
  sending: false,
  set: (patch) => set(patch),
}));

const playerDeps = (): RankDeps => ({
  get: () => usePlayer.getState().player,
  update: (fn: (p: Player) => Player) => usePlayer.getState().update(fn),
});

/** Lê o ranking do dia `date` (as melhores linhas, quantos entraram e a posição do jogador). */
export async function refreshDailyRank(date: string) {
  const store = useDailyRank.getState();
  if (!dailyRankAvailable()) return;
  if (store.date !== date) store.set({ status: "loading", date, top: [] });
  else if (store.status !== "ready") store.set({ status: "loading" });
  try {
    const server = await dailyRankBackend();
    const lang = rankLang();
    const [me, top, size] = await Promise.all([
      server.uid(),
      server.top(lang, date, DAILY_TOP),
      server.count(lang, date),
    ]);
    const rec = dailyRecord(usePlayer.getState().player, date);
    let myRank: number | undefined;
    const at = top.findIndex((r) => r.uid === me);
    if (at >= 0) myRank = at + 1;
    else if (rec?.state === "done" && typeof rec.score === "number") {
      // Fora das melhores linhas: conta quem está à frente (os com os mesmos pontos ou mais).
      const ahead = await server.atLeast(lang, date, rec.score);
      const mine = ahead.find((r) => r.uid === me);
      myRank = mine ? rankOf(mine, ahead) : rec.rank;
    }
    useDailyRank.getState().set({
      status: "ready",
      date,
      me,
      top,
      size: Math.max(size, top.length, myRank ?? 0),
      myRank,
    });
  } catch {
    useDailyRank.getState().set({ status: "offline" });
  }
}

/** Espera depois de abrir o app antes de pagar os dias fechados e enviar o que ficou para trás. */
const SYNC_DELAY = 1500;

/**
 * Fica montado no app: pouco depois de abrir, envia os pontos que esperavam a internet e paga o
 * prêmio dos dias já fechados (a janela do prêmio abre na tela inicial ou na do diário).
 */
export function DailyRankSync() {
  const has = usePlayer((s) => !!s.player.dailyRank);
  useEffect(() => {
    if (!has || !dailyRankAvailable()) return;
    const timer = window.setTimeout(() => {
      syncDailyRank(playerDeps())
        .then((fresh) => {
          const last = fresh.at(-1);
          if (last) useDailyRank.getState().set({ result: last });
        })
        .catch(() => {});
    }, SYNC_DELAY);
    return () => window.clearTimeout(timer);
  }, [has]);
  return null;
}

/**
 * Partida do desafio: registra o começo da partida que vale e, ao terminar, envia os pontos.
 * `played` é como a partida estava ao abrir (com jogadas feitas antes do ranking, ela não vale).
 */
export function useDailyRankMatch(opts: {
  daily: boolean;
  date: string;
  sessionKey: string;
  seed: string | undefined;
  played: boolean;
  complete: boolean;
  score: number;
  /** Muda a cada jogada: sem internet no começo, tenta de novo na jogada seguinte. */
  tick: number;
}) {
  const { daily, date, sessionKey, seed, complete, score, tick } = opts;
  const rec = usePlayer((s) =>
    daily ? dailyRecord(s.player, date) : undefined,
  );
  // Como a partida estava na primeira vez que esta tela a viu (por semente).
  const [opened, setOpened] = useState(() => ({ seed, played: opts.played }));
  if (opened.seed !== seed) setOpened({ seed, played: opts.played });
  const played = opened.seed === seed ? opened.played : opts.played;
  const ranked = daily && isRankedSeed(seed, sessionKey);
  useEffect(() => {
    if (!ranked || rec) return;
    startDailyRank(playerDeps(), { date, seed, sessionKey, played }).catch(
      (e) => reportStartFailure(date, e),
    );
  }, [ranked, rec, date, seed, sessionKey, played, tick]);
  const state = rec?.state;
  useEffect(() => {
    if (!ranked || !complete || state !== "started") return;
    useDailyRank.getState().set({ sending: true });
    finishDailyRank(playerDeps(), date, score)
      .catch(() => {})
      .finally(() => {
        useDailyRank.getState().set({ sending: false });
        void refreshDailyRank(date);
      });
  }, [ranked, complete, state, date, score]);
}

const practiceText = (rec: DailyRankRecord) =>
  rec.reason === "declined"
    ? t.practice.declined
    : rec.reason === "before"
      ? t.practice.before
      : rec.reason === "already"
        ? t.practice.already
        : rec.reason === "closed"
          ? t.practice.closed
          : t.practice.other;

/**
 * Pergunta se o jogador quer pôr os pontos da partida que vale no ranking de hoje. O envio é
 * opcional para medir o interesse: daily_rank_ask (mostrada) × daily_rank_choice (send/skip).
 */
function DailyRankAsk({
  date,
  score,
  source,
}: {
  date: string;
  score: number;
  source: "resultado" | "diario";
}) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    track("daily_rank_ask", { score, source });
  }, [date, score, source]);
  const choose = (send: boolean) => {
    if (busy) return;
    setBusy(true);
    if (send) useDailyRank.getState().set({ sending: true });
    chooseDailyRank(playerDeps(), date, send, source)
      .catch(() => {})
      .finally(() => {
        setBusy(false);
        if (!send) return;
        useDailyRank.getState().set({ sending: false });
        void refreshDailyRank(date);
      });
  };
  return (
    <div className="daily-rank-ask" role="group" aria-label={t.askLabel}>
      <p>
        <Trophy size={16} aria-hidden="true" /> <span>{t.ask(score)}</span>
      </p>
      <div className="daily-rank-ask-actions">
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={() => choose(true)}
        >
          {t.askSend}
        </button>
        <button
          type="button"
          className="button result-ghost"
          disabled={busy}
          onClick={() => choose(false)}
        >
          {t.askSkip}
        </button>
      </div>
    </div>
  );
}

/** Linha do ranking no fim da partida do desafio. */
export function DailyRankMatchNote({
  date,
  ranked,
}: {
  date: string;
  /** A partida na tela é a que vale (não um "Jogar de novo"). */
  ranked: boolean;
}) {
  const rec = usePlayer((s) => dailyRecord(s.player, date));
  const sending = useDailyRank((s) => s.sending);
  const live = useDailyRank((s) => (s.date === date ? s.myRank : undefined));
  const size = useDailyRank((s) => (s.date === date ? s.size : 0));
  if (!dailyRankAvailable() || !rec) return null;
  if (ranked && awaitingChoice(rec))
    return <DailyRankAsk date={date} score={rec.score!} source="resultado" />;
  const text = !ranked
    ? t.resultPractice
    : rec.state === "practice"
      ? rec.reason === "closed"
        ? t.resultClosed
        : rec.reason === "already" ||
            rec.reason === "before" ||
            rec.reason === "declined"
          ? practiceText(rec)
          : t.practice.other
      : rec.state === "started"
        ? sending
          ? t.resultSending
          : t.resultPending
        : t.resultNow(
            rec.score ?? 0,
            live ?? rec.rank ?? 1,
            Math.max(size, rec.size ?? 0, live ?? 0),
          );
  return (
    <p className="daily-rank-note" role="status">
      <Trophy size={16} aria-hidden="true" /> <span>{text}</span>
      {ranked && rec.state === "done" && (
        <Link
          className="daily-rank-note-link"
          to="/daily?ranking=1"
          onClick={() => track("daily_rank_view", { source: "resultado" })}
        >
          {t.seeAll}
        </Link>
      )}
    </p>
  );
}

function Face({ row, size }: { row: DailyRankEntry; size: number }) {
  const frame = isFrameId(row.frame) ? row.frame : undefined;
  return (
    <FramedAvatar
      opponent={avatarOf(row.avatar)}
      size={frame ? Math.round(size * 0.75) : size}
      frame={frame}
      plus={row.plus === true}
    />
  );
}

/** Cartão "Ranking de hoje" na tela do diário: prêmios, pódio, sua posição e a lista completa. */
export function DailyRankCard({ date }: { date: string }) {
  const { status, top, size, myRank, me } = useDailyRank();
  const rec = usePlayer((s) => dailyRecord(s.player, date));
  const player = usePlayer((s) => s.player);
  const [search, setSearch] = useSearchParams();
  const [open, setOpen] = useState(search.get("ranking") === "1");
  const available = dailyRankAvailable();
  useEffect(() => {
    if (!available) return;
    track("daily_rank_view", {
      source: search.get("ranking") === "1" ? "resultado" : "diario",
    });
    void refreshDailyRank(date);
    // Só ao abrir a tela (o parâmetro é lido uma vez).
  }, [available, date]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!available) return null;
  const lang = rankLang();
  const left = closeAt(lang, date) - Date.now();
  const podium = top.slice(0, DAILY_PRIZES.length).filter((r) => r.score > 0);
  const mine =
    rec?.state === "done" && myRank
      ? t.you(myRank, Math.max(size, myRank), rec.score ?? 0)
      : rec?.state === "started" && typeof rec.score === "number"
        ? t.youPending(rec.score)
        : rec?.state === "practice"
          ? practiceText(rec)
          : rec?.state === "done"
            ? t.you(
                rec.rank ?? 1,
                Math.max(size, rec.size ?? 1),
                rec.score ?? 0,
              )
            : t.playToEnter;
  const close = () => {
    setOpen(false);
    if (search.get("ranking")) {
      search.delete("ranking");
      setSearch(search, { replace: true });
    }
  };
  return (
    <section className="daily-rank-card" aria-label={t.title}>
      <div className="daily-rank-head">
        <Trophy size={22} aria-hidden="true" />
        <h2>{t.title}</h2>
        {left > 0 && (
          <span className="daily-rank-closes">
            <Clock3 size={14} aria-hidden="true" /> {t.closesIn(left)}
          </span>
        )}
      </div>
      {/* Com pódio, o prêmio vai no selo de cada rosto; sem ninguém, fica a fila. */}
      {podium.length === 0 && (
        <ul className="daily-rank-prizes" aria-label={t.prizesLabel}>
          {DAILY_PRIZES.map((coins, i) => (
            <li
              key={i}
              className={`p${i + 1}`}
              aria-label={t.prize(i + 1, coins)}
            >
              <b aria-hidden="true">{t.rank(i + 1)}</b>
              <CoinIcon size={15} /> <span aria-hidden="true">{coins}</span>
            </li>
          ))}
        </ul>
      )}
      {podium.length ? (
        <ol className="daily-podium">
          {podium.map((r, i) => (
            <li
              key={r.uid}
              className={`p${i + 1} ${r.uid === me ? "mine" : ""}`}
            >
              <span className="daily-podium-face">
                <Face row={r} size={i === 0 ? 54 : 44} />
                <span
                  className="daily-podium-prize"
                  role="img"
                  aria-label={t.prize(i + 1, DAILY_PRIZES[i])}
                >
                  <CoinIcon size={13} />
                  <span aria-hidden="true">{DAILY_PRIZES[i]}</span>
                </span>
              </span>
              <span className="daily-podium-name">
                <span className="sr-only">{t.rank(i + 1)} </span>
                <span {...(r.uid === me ? {} : CLARITY_MASK)}>
                  {r.uid === me ? t.you2 : shownName(player, r.uid, r.name)}
                </span>
              </span>
              <small>{t.pointsLabel(r.score)}</small>
              {/* Pedestal (prata, ouro e bronze), o do 1º mais alto. */}
              <span className="daily-pedestal" aria-hidden="true">
                {t.rank(i + 1)}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="daily-rank-empty">
          {status === "loading" || status === "idle"
            ? t.loading
            : status === "offline"
              ? t.offline
              : t.empty}
        </p>
      )}
      {awaitingChoice(rec) && (
        <DailyRankAsk date={date} score={rec!.score!} source="diario" />
      )}
      <div className="daily-rank-mebar">
        {!awaitingChoice(rec) && <p className="daily-rank-me">{mine}</p>}
        {top.length > 0 && (
          <button
            type="button"
            className="button result-ghost daily-rank-all"
            onClick={() => {
              setOpen(true);
              track("daily_rank_view", { source: "lista" });
            }}
          >
            {t.seeAll}
          </button>
        )}
      </div>
      {open && top.length > 0 && (
        <DailyRankList
          rows={top}
          me={me}
          size={size}
          left={left}
          mine={
            rec?.state === "done" && myRank
              ? {
                  rank: myRank,
                  row: {
                    uid: me ?? "me",
                    name: "",
                    avatar: player.avatar,
                    ...(player.frame ? { frame: player.frame } : {}),
                    score: rec.score ?? 0,
                  },
                }
              : undefined
          }
          onClose={close}
        />
      )}
    </section>
  );
}

/** Linhas mostradas na lista antes das reticências (referência: docs/referencias/ranking-diario-chatgpt.png). */
export const LIST_ROWS = 10;

/**
 * Lista do ranking do dia: os LIST_ROWS primeiros e, se o jogador estiver mais abaixo, "…" e a
 * linha dele fixa no fim.
 */
function DailyRankList({
  rows,
  me,
  mine,
  size,
  left,
  onClose,
}: {
  rows: DailyRankEntry[];
  me?: string;
  /** Quantos jogaram hoje e quanto falta para fechar (a linha embaixo do título). */
  size: number;
  left: number;
  /** Posição e linha do jogador (para quando ele não está entre os primeiros). */
  mine?: { rank: number; row: DailyRankEntry };
  onClose: () => void;
}) {
  const player = usePlayer((s) => s.player);
  const shown = rows.slice(0, LIST_ROWS);
  const at = rows.findIndex((r) => r.uid === me);
  const pinned =
    at >= LIST_ROWS
      ? { rank: at + 1, row: rows[at] }
      : at < 0 && mine
        ? mine
        : undefined;
  const line = (r: DailyRankEntry, rank: number) => (
    <li
      key={r.uid}
      className={`${r.uid === me ? "mine" : ""} ${rank <= DAILY_PRIZES.length && r.score > 0 ? `p${rank}` : ""}`}
    >
      <span className="daily-rank-pos">
        <span className="sr-only">{t.rankLabel} </span>
        {t.rank(rank)}
      </span>
      <Face row={r} size={30} />
      <span className="daily-rank-name">
        {r.uid === me || !onlineAvailable() ? (
          <span {...(r.uid === me ? {} : CLARITY_MASK)}>
            {r.uid === me ? t.you2 : shownName(player, r.uid, r.name)}
          </span>
        ) : (
          <Link
            to={`/jogador/${r.uid}`}
            state={{ row: { ...r, xp: 0 } }}
            aria-label={playerT.open(shownName(player, r.uid, r.name))}
            {...CLARITY_MASK}
          >
            {shownName(player, r.uid, r.name)}
          </Link>
        )}
      </span>
      <span className="daily-rank-score">{r.score}</span>
    </li>
  );
  return (
    <div
      className="swap-backdrop daily-rank-backdrop"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="swap-dialog daily-rank-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t.listTitle}
      >
        <button
          type="button"
          className="daily-rank-x"
          aria-label={t.close}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
        <div className="daily-rank-top">
          <h2 className="daily-rank-title">
            <Trophy size={22} aria-hidden="true" />
            {t.title}
          </h2>
          <p className="daily-rank-sub">
            {t.playersCount(size)}
            {left > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="daily-rank-sub-close">
                  <Clock3 size={13} aria-hidden="true" /> {t.closesIn(left)}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="daily-rank-list-head" aria-hidden="true">
          <span>#</span>
          <span>{t.player}</span>
          <span>{t.pointsHead}</span>
        </div>
        <ol className="daily-rank-list">
          {shown.map((r, i) => line(r, i + 1))}
        </ol>
        {/* A sua linha fica fora da parte que rola: sempre à vista. */}
        {pinned && (
          <ol className="daily-rank-list daily-rank-pin">
            <li className="daily-rank-gap" aria-hidden="true">
              …
            </li>
            {line(pinned.row, pinned.rank)}
          </ol>
        )}
      </div>
    </div>
  );
}

/** Arte da janela do pódio: o panda comemorando com o troféu (public/art/ranking). */
export const PODIUM_ART = "/art/ranking/podio.webp";

/**
 * Janela do resultado de ontem (as moedas já foram pagas ao ler). Na tela inicial, espera a
 * recompensa diária, para não abrir duas janelas juntas.
 */
export function DailyRankResultFlow({ home = false }: { home?: boolean }) {
  const shown = useDailyRank((s) => s.result);
  const set = useDailyRank((s) => s.set);
  const player = usePlayer((s) => s.player);
  // Na tela inicial, depois da recompensa diária e do resultado da liga (uma janela por vez).
  const league = useLeague((s) => !!s.result);
  const waiting =
    home &&
    (league ||
      !(player.tutorialDone && rewardOf(player.loginReward, today()).claimed));
  const celebrated = useRef(false);
  const result = shown?.result;
  useEffect(() => {
    if (!result || waiting || celebrated.current) return;
    celebrated.current = true;
    if (result.coins > 0) {
      playSfx(player.sound, "win");
      buzz(player.vibration, "win");
    }
  }, [result, waiting, player.sound, player.vibration]);
  if (!result || waiting) return null;
  const podium = result.rank <= DAILY_PRIZES.length && result.score > 0;
  const close = () => {
    celebrated.current = false;
    set({ result: undefined });
  };
  return (
    <div className="swap-backdrop result-backdrop daily-rank-result-backdrop">
      <motion.div
        className={`swap-dialog result-dialog daily-rank-result ${podium ? "podium" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={t.dialogTitle}
        initial={player.animations ? { opacity: 0, scale: 0.85, y: 16 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      >
        {podium && <span className="result-rays" aria-hidden="true" />}
        <h2>{t.dialogTitle}</h2>
        {podium ? (
          // Arte do pódio (panda e troféu, gerada no ChatGPT); o lugar entra por cima, no troféu.
          <span className={`daily-rank-art p${result.rank}`}>
            <img src={PODIUM_ART} alt="" draggable={false} />
            <b>{t.rank(result.rank)}</b>
          </span>
        ) : (
          <span className="daily-rank-medal">
            <Trophy size={64} aria-hidden="true" />
            <b>{t.rank(result.rank)}</b>
          </span>
        )}
        {podium && <p className="daily-rank-podium">{t.podium}</p>}
        <p className="daily-rank-placed">
          {t.placed(result.rank, result.size)}
        </p>
        {result.coins > 0 ? (
          <p className="daily-rank-coins">
            <img src="/art/loja/moedas.webp" alt="" draggable={false} />
            {t.coins(result.coins)}
          </p>
        ) : result.noPlay ? (
          <p className="daily-rank-noplay">
            {isIos() ? t.noPlayIos : t.noPlay}
          </p>
        ) : (
          <p className="daily-rank-keep">{t.keepGoing}</p>
        )}
        <div className="daily-rank-result-actions">
          <Link
            className="button primary"
            to="/play/daily"
            onClick={() => {
              track("daily_rank_play_today");
              close();
            }}
          >
            {t.playToday}
          </Link>
          <button type="button" className="button result-ghost" onClick={close}>
            {t.ok}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
