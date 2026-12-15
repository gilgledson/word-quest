import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Clock3, Trophy } from "lucide-react";
import { motion } from "motion/react";
import { create } from "zustand";
import { CoinIcon } from "../components/CoinIcon";
import { FramedAvatar } from "../components/FrameArt";
import { avatarOf } from "../game/avatars";
import {
  closeAt,
  DAILY_PRIZES,
  DAILY_TOP,
  dailyRecord,
  dayBefore,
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
  dailyRankAvailable,
  dailyRankBackend,
  finishDailyRank,
  rankLang,
  startDailyRank,
  syncDailyRank,
  type DailyRankEntry,
  type RankDeps,
} from "../services/dailyRank";
import { buzz } from "../services/haptics";
import type { Player } from "../services/repository";
import { playSfx } from "../services/sound";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { useLeague } from "./League";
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
  /** Pódio de ontem ("Campeões de ontem"). */
  yesterday: DailyRankEntry[];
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
  yesterday: [],
  sending: false,
  set: (patch) => set(patch),
}));

const playerDeps = (): RankDeps => ({
  get: () => usePlayer.getState().player,
  update: (fn: (p: Player) => Player) => usePlayer.getState().update(fn),
});

/** Lê o ranking do dia `date` (as melhores linhas, quantos entraram, a posição do jogador e ontem). */
export async function refreshDailyRank(date: string) {
  const store = useDailyRank.getState();
  if (!dailyRankAvailable()) return;
  if (store.date !== date) store.set({ status: "loading", date, top: [] });
  else if (store.status !== "ready") store.set({ status: "loading" });
  try {
    const server = await dailyRankBackend();
    const lang = rankLang();
    const [me, top, size, yesterday] = await Promise.all([
      server.uid(),
      server.top(lang, date, DAILY_TOP),
      server.count(lang, date),
      server.top(lang, dayBefore(date), DAILY_PRIZES.length),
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
      yesterday: yesterday.filter((r) => r.score > 0),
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
      () => {},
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
  rec.reason === "before"
    ? t.practice.before
    : rec.reason === "already"
      ? t.practice.already
      : rec.reason === "closed"
        ? t.practice.closed
        : t.practice.other;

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
  const text = !ranked
    ? t.resultPractice
    : rec.state === "practice"
      ? rec.reason === "closed"
        ? t.resultClosed
        : rec.reason === "already" || rec.reason === "before"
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
  const { status, top, size, myRank, me, yesterday } = useDailyRank();
  const rec = usePlayer((s) => dailyRecord(s.player, date));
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
      {podium.length ? (
        <ol className="daily-podium">
          {podium.map((r, i) => (
            <li
              key={r.uid}
              className={`p${i + 1} ${r.uid === me ? "mine" : ""}`}
            >
              <span className="daily-podium-place" aria-hidden="true">
                {i + 1}
              </span>
              <Face row={r} size={i === 0 ? 54 : 44} />
              <span className="daily-podium-name">
                <span className="sr-only">{t.rank(i + 1)} </span>
                <span {...(r.uid === me ? {} : CLARITY_MASK)}>
                  {r.uid === me ? t.you2 : r.name}
                </span>
              </span>
              <small>{t.pointsLabel(r.score)}</small>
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
      <p className="daily-rank-me">{mine}</p>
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
      {yesterday.length > 0 && (
        <div className="daily-rank-yesterday">
          <span>{t.yesterday}</span>
          <ol>
            {yesterday.map((r, i) => (
              <li key={r.uid}>
                <span className="sr-only">{t.rank(i + 1)} </span>
                <Face row={r} size={26} />
                <span {...(r.uid === me ? {} : CLARITY_MASK)}>
                  {r.uid === me ? t.you2 : r.name}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {open && top.length > 0 && (
        <DailyRankList rows={top} me={me} onClose={close} />
      )}
    </section>
  );
}

/** Lista do ranking do dia (as DAILY_TOP melhores linhas). */
function DailyRankList({
  rows,
  me,
  onClose,
}: {
  rows: DailyRankEntry[];
  me?: string;
  onClose: () => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  // Ao abrir, a linha "Você" fica à vista.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(".mine")
      ?.scrollIntoView?.({ block: "center" });
  }, []);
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
        <h2>{t.listTitle}</h2>
        <div className="daily-rank-list-head" aria-hidden="true">
          <span>#</span>
          <span>{t.player}</span>
          <span>{t.pointsHead}</span>
        </div>
        <ol className="daily-rank-list" ref={listRef}>
          {rows.map((r, i) => (
            <li
              key={r.uid}
              className={`${r.uid === me ? "mine" : ""} ${i < DAILY_PRIZES.length && r.score > 0 ? `p${i + 1}` : ""}`}
            >
              <span className="daily-rank-pos">
                <span className="sr-only">{t.rankLabel} </span>
                {i + 1}
              </span>
              <Face row={r} size={34} />
              <span className="daily-rank-name">
                <span {...(r.uid === me ? {} : CLARITY_MASK)}>
                  {r.uid === me ? t.you2 : r.name}
                </span>
              </span>
              <span className="daily-rank-score">{t.points(r.score)}</span>
            </li>
          ))}
        </ol>
        <button type="button" className="button primary" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </div>
  );
}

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
        <span className={`daily-rank-medal p${podium ? result.rank : 0}`}>
          <Trophy size={64} aria-hidden="true" />
          <b>{t.rank(result.rank)}</b>
        </span>
        {podium && <p className="daily-rank-podium">{t.podium}</p>}
        <p className="daily-rank-placed">
          {t.placed(result.rank, result.size)}
        </p>
        {result.coins > 0 ? (
          <p className="league-coins">
            <img src="/art/loja/moedas.webp" alt="" draggable={false} />
            {t.coins(result.coins)}
          </p>
        ) : result.noPlay ? (
          <p className="daily-rank-noplay">{t.noPlay}</p>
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
