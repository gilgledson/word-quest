import { CLARITY_MASK } from "../services/clarity";
import { coinSource } from "../services/coinFlow";
import { Fragment, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock3,
  Sparkles,
  Swords,
  UserCheck,
  Zap,
  UserPlus,
} from "lucide-react";
import { motion } from "motion/react";
import { create } from "zustand";
import {
  TIERS,
  demoteCount,
  promoteCount,
  rankGroup,
  tierUp,
  weekEnd,
  type Tier,
  type WeekResult,
} from "../../functions/league.js";
import { CoinIcon } from "../components/CoinIcon";
import { FramedAvatar } from "../components/FrameArt";
import { isPlus } from "../game/premium";
import { today } from "../data/catalog";
import { videosLeft } from "../game/rewarded";
import { canOffer, useRewarded } from "../services/rewardedAds";
import { avatarOf } from "../game/avatars";
import { isFrameId } from "../game/frames";
import { XP_BOOST, buyXpBoost, leagueNow } from "../game/league";
import { rewardOf } from "../game/loginReward";
import {
  claimLeagueResult,
  leagueAvailable,
  leagueBackend,
  syncLeague,
  type LeagueEntry,
} from "../services/league";
import type { Player } from "../services/repository";
import { buzz } from "../services/haptics";
import { onlineAvailable } from "../services/online";
import { syncProfile } from "../services/profile";
import { playSfx } from "../services/sound";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { leagueT as t } from "../i18n/screens";
import { playerT } from "../i18n/player";
import { challengeLink } from "./Friends";
import { befriend, useBond } from "./friendActions";

/**
 * Ligas semanais (plano: docs/planos/ligas-semanais.md; referência:
 * docs/referencias/ligas/ligas-chatgpt.png): a tela /liga, o card da tela inicial, a folha do
 * resultado da semana e a sincronização (envio do XP e leitura do grupo).
 */

/** Emblema de cada liga (gerados no ChatGPT; public/art/ligas). */
export const tierArt = (tier: Tier) => `/art/ligas/${tier}.webp`;

type Status = "idle" | "loading" | "ready" | "offline";
interface LeagueStore {
  status: Status;
  /** uid deste aparelho no servidor (para achar a linha "Você"). */
  me?: string;
  entries: LeagueEntry[];
  /** Resultado da semana passada ainda não mostrado. */
  result?: WeekResult;
  set: (patch: Partial<LeagueStore>) => void;
}
export const useLeague = create<LeagueStore>((set) => ({
  status: "idle",
  entries: [],
  set: (patch) => set(patch),
}));

const playerDeps = () => ({
  get: () => usePlayer.getState().player,
  update: (fn: (p: Player) => Player) => usePlayer.getState().update(fn),
});

/**
 * Envia o XP pendente, paga o resultado da semana passada (uma vez) e lê o grupo desta semana.
 * Sem internet, a liga fica "offline" e o XP continua guardado.
 */
export async function refreshLeague() {
  const store = useLeague.getState();
  if (!leagueAvailable()) return store.set({ status: "offline" });
  if (store.status === "idle") store.set({ status: "loading" });
  try {
    const deps = playerDeps();
    const server = await leagueBackend();
    const me = await server.uid();
    await syncLeague(deps);
    const state = await server.state();
    let result: WeekResult | undefined;
    coinSource("liga");
    deps.update((p) => {
      const claimed = claimLeagueResult(p, state);
      result = claimed.result;
      return claimed.player;
    });
    if (result)
      track("league_result", {
        tier: result.tier,
        rank: result.rank,
        size: result.size,
        moved: result.moved,
      });
    const cur = leagueNow(deps.get());
    const entries = cur.seat
      ? await server.group({ week: cur.week, ...cur.seat })
      : [];
    useLeague.getState().set({
      status: "ready",
      me,
      entries,
      ...(result ? { result } : {}),
    });
  } catch {
    useLeague.getState().set({ status: "offline" });
  }
}

/**
 * Fica montado no app: alguns segundos depois de abrir, sincroniza a liga; depois, envia o XP
 * sempre que ele aumenta (ao terminar cada jogada que rendeu XP).
 */
/** Espera depois de abrir antes de ler a liga (curta: a tela inicial mostra o shimmer até ela chegar). */
export const LEAGUE_SYNC_DELAY = 500;

/** Por quanto tempo, no máximo, a tela inicial fica em shimmer esperando a liga e o vídeo. */
export const HOME_SHIMMER_MS = 8000;

/** A liga deste jogador ainda vai ser lida do servidor (LeagueSync, logo depois de abrir). */
function useLeagueLoading() {
  const player = usePlayer((s) => s.player);
  const { status, entries } = useLeague();
  return (
    leagueAvailable() &&
    player.tutorialDone &&
    !!(player.league || player.leagueTier) &&
    (status === "idle" || status === "loading") &&
    !entries.length
  );
}

/** A liga tem o que ler do servidor (o card dela entra no shimmer da tela inicial). */
export function useLeagueWaits() {
  const player = usePlayer((s) => s.player);
  return (
    leagueAvailable() &&
    player.tutorialDone &&
    !!(player.league || player.leagueTier)
  );
}

/**
 * A tela inicial ainda carrega: a liga (posição e rivais) ou o primeiro vídeo premiado. O card da
 * liga e o banner do vídeo ficam em shimmer até os DOIS chegarem, para aparecerem juntos (no máximo
 * HOME_SHIMMER_MS depois de abrir a tela).
 */
export function useHomeLoading() {
  const league = useLeagueLoading();
  const left = usePlayer((s) => videosLeft(s.player.rewarded, today()));
  const { loading, ready } = useRewarded();
  const video = loading && !ready && canOffer(true, left);
  const [capped, setCapped] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setCapped(true), HOME_SHIMMER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return !capped && (league || video);
}

export function LeagueSync() {
  const xp = usePlayer((s) => s.player.league?.xp ?? 0);
  const ready = usePlayer((s) => s.player.tutorialDone);
  // Quem nunca fez XP de liga não tem o que enviar nem resultado para ler: o Firebase só é baixado
  // quando há liga (ou ao abrir /liga).
  const joined = usePlayer((s) => !!(s.player.league || s.player.leagueTier));
  useEffect(() => {
    if (!ready || !joined) return;
    const timer = window.setTimeout(
      () => void refreshLeague(),
      LEAGUE_SYNC_DELAY,
    );
    return () => window.clearTimeout(timer);
  }, [ready, joined]);
  useEffect(() => {
    if (ready && xp > 0) void syncLeague(playerDeps());
  }, [ready, xp]);
  // Perfil público (o que os outros veem ao tocar no nome na liga): sai quando algo dele muda.
  const profileKey = usePlayer(
    (s) =>
      `${s.player.name}|${s.player.avatar}|${s.player.frame ?? ""}|${Object.keys(s.player.duels).length}|${Object.keys(s.player.stars).length}|${Object.keys(s.player.wordsFound).length}`,
  );
  useEffect(() => {
    if (ready && joined) syncProfile(playerDeps().get);
  }, [ready, joined, xp, profileKey]);
  return null;
}

interface Row extends LeagueEntry {
  mine: boolean;
}
/**
 * Classificação do grupo como o jogador a vê: a linha dele com o XP do aparelho (que pode estar à
 * frente do servidor) e, antes do primeiro envio, a linha dele no fim.
 */
export function standings(
  entries: LeagueEntry[],
  me: string | undefined,
  p: Player,
  now = Date.now(),
): Row[] {
  const cur = leagueNow(p, now);
  const rows: Row[] = entries.map((e) => ({ ...e, mine: e.uid === me }));
  const mine = rows.find((r) => r.mine);
  if (mine) {
    mine.xp = Math.max(mine.xp, cur.xp);
    // Avatar e moldura de agora: o servidor só recebe os novos no próximo envio de XP.
    mine.avatar = p.avatar;
    if (p.frame) mine.frame = p.frame;
    else delete mine.frame;
    if (isPlus(p, now)) mine.plus = true;
    else delete mine.plus;
  } else if (cur.xp > 0)
    rows.push({
      uid: me ?? "me",
      name: p.name,
      avatar: p.avatar,
      ...(p.frame ? { frame: p.frame } : {}),
      ...(isPlus(p, now) ? { plus: true } : {}),
      xp: cur.xp,
      at: Infinity,
      mine: true,
    });
  return rankGroup(rows);
}

/** Liga do jogador agora: a do assento desta semana, ou a última que o servidor disse. */
const tierOfPlayer = (p: Player, now = Date.now()): Tier =>
  leagueNow(p, now).seat?.tier ?? p.leagueTier ?? "bronze";

function Emblem({ tier, size }: { tier: Tier; size: number }) {
  return (
    <img
      className="league-emblem"
      src={tierArt(tier)}
      alt=""
      width={size}
      height={size}
      draggable={false}
    />
  );
}

/** Minutos de dobro de XP que faltam (atualiza sozinho a cada 20 s enquanto está ligado). */
function useBoostMinutes() {
  const until = usePlayer((s) => s.player.xpBoostUntil ?? 0);
  const [, tick] = useState(0);
  const left = Math.max(0, until - Date.now());
  const on = left > 0;
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 20_000);
    return () => window.clearInterval(timer);
  }, [on]);
  return left > 0 ? Math.ceil(left / 60_000) : 0;
}

/**
 * Botão "2× XP" no cartão da liga (referência: docs/referencias/liga-dobro-xp-chatgpt.png): por
 * XP_BOOST.price moedas, todo XP vale o dobro por 1 hora. Ligado, fica roxo com o tempo que falta e
 * o toque compra mais 1 hora. Sem moedas, o toque só avisa quanto falta.
 */
export function XpBoostButton() {
  const coins = usePlayer((s) => s.player.coins);
  const update = usePlayer((s) => s.update);
  const minutes = useBoostMinutes();
  const short = coins < XP_BOOST.price;
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(""), 2500);
    return () => window.clearTimeout(timer);
  }, [note]);
  const buy = () => {
    if (short) {
      setNote(t.boostNeed(XP_BOOST.price - coins));
      return;
    }
    coinSource("dobro_xp");
    update((p) => buyXpBoost(p));
    track("xp_boost_bought", {
      price: XP_BOOST.price,
      extend: minutes > 0 ? 1 : 0,
    });
  };
  return (
    <span className="xp-boost-slot">
      <button
        type="button"
        className={`xp-boost-btn ${minutes ? "on" : ""} ${short ? "short" : ""}`}
        aria-label={
          minutes
            ? t.boostExtendLabel(minutes, XP_BOOST.price)
            : t.boostBuyLabel(XP_BOOST.price)
        }
        onClick={buy}
      >
        <Zap size={16} fill="currentColor" aria-hidden="true" />
        {minutes ? (
          <>
            {t.boostShort(minutes)} <small>{t.boostMore}</small>
          </>
        ) : (
          <>
            {t.boostChip} <CoinIcon size={16} /> {XP_BOOST.price}
          </>
        )}
      </button>
      <span className="xp-boost-note" role="status">
        {note}
      </span>
    </span>
  );
}

/** Tela /liga: as ligas, a regra da semana, o tempo que falta e a classificação do grupo. */
export function LeaguePage() {
  const player = usePlayer((s) => s.player);
  const { status, entries, me } = useLeague();
  useEffect(() => {
    track("league_view");
    void refreshLeague();
  }, []);
  const now = Date.now();
  const cur = leagueNow(player, now);
  const tier = tierOfPlayer(player, now);
  // Sem o grupo lido (carregando ou sem internet), a lista não aparece: sozinho, o jogador seria
  // sempre o 1º. Fica o XP da semana guardado no aparelho.
  const rows = entries.length ? standings(entries, me, player, now) : [];
  const size = rows.length;
  const up = tier === "diamante" ? 0 : promoteCount(size);
  const down = tier === "bronze" ? 0 : demoteCount(size);
  // Desafiar e pedir amizade direto na linha (sem abrir o perfil): o grupo é do mesmo idioma.
  const actions = onlineAvailable();
  const boostMin = useBoostMinutes();
  // O placar rola por dentro: ao abrir (e quando o grupo chega), a linha "Você" aparece no meio.
  const listRef = useRef<HTMLOListElement>(null);
  const mineAt = rows.findIndex((r) => r.mine);
  useEffect(() => {
    const list = listRef.current;
    const mine = list?.querySelector<HTMLElement>(".league-row.mine");
    if (!list || !mine || list.scrollHeight <= list.clientHeight) return;
    const from = list.getBoundingClientRect();
    const at = mine.getBoundingClientRect();
    list.scrollTop += at.top - from.top - (list.clientHeight - at.height) / 2;
  }, [mineAt, rows.length]);
  return (
    <div className="league-page">
      <div className="page-heading league-heading">
        <h1>{t.title}</h1>
      </div>
      <div className="league-head">
        <ol className="league-tiers" aria-label={t.tiersLabel}>
          {TIERS.map((id) => (
            <li
              key={id}
              className={id === tier ? "current" : ""}
              aria-current={id === tier ? "true" : undefined}
            >
              <Emblem tier={id} size={56} />
              <span>{t.tiers[id]}</span>
            </li>
          ))}
        </ol>
        <section className="league-info" aria-label={t.current}>
          <Emblem tier={tier} size={64} />
          <span className="league-info-text">
            <h2>{t.league(t.tiers[tier])}</h2>
            <p>
              {tier === "diamante"
                ? t.topLeague
                : t.topRise(
                    size ? promoteCount(size) : 10,
                    t.tiers[tierUp(tier)],
                  )}
            </p>
          </span>
          <span className="league-info-side">
            <span className="league-ends">
              <Clock3 size={16} aria-hidden="true" />{" "}
              {t.endsIn(weekEnd(cur.week) - now)}
            </span>
            {(rows.length > 0 || cur.xp > 0) && <XpBoostButton />}
          </span>
        </section>
      </div>
      <section
        className={`league-board ${actions ? "has-actions" : ""}`}
        aria-label={t.groupLabel}
      >
        {!rows.length ? (
          <p className="league-empty">
            {status === "loading"
              ? t.loading
              : cur.xp > 0
                ? t.weekXp(cur.xp)
                : t.joinHint}
            <small>
              <Sparkles size={14} aria-hidden="true" /> {t.howXp}
            </small>
          </p>
        ) : (
          <>
            <div className="league-board-head" aria-hidden="true">
              <span>#</span>
              <span>{t.player}</span>
              <span>{t.xp}</span>
            </div>
            <ol className="league-rows" ref={listRef}>
              {rows.map((r, i) => {
                const rank = i + 1;
                const frame = isFrameId(r.frame) ? r.frame : undefined;
                // As faixas das zonas ficam em linhas próprias, entre os jogadores.
                return (
                  <Fragment key={r.uid}>
                    {rank === size - down + 1 && down > 0 && (
                      <li className="league-zone-row">
                        <span className="league-zone demo">
                          <ArrowDown size={14} aria-hidden="true" /> {t.demo}
                        </span>
                      </li>
                    )}
                    <li
                      className={`league-row ${r.mine ? "mine" : ""} ${rank <= up && r.xp > 0 ? "promo" : ""} ${rank > size - down ? "demo" : ""}`}
                    >
                      <span className={`league-rank r${rank}`}>
                        <span className="sr-only">{t.rank} </span>
                        {rank}
                      </span>
                      <Link
                        className="league-row-link"
                        to={r.mine ? "/profile" : `/jogador/${r.uid}`}
                        state={r.mine ? undefined : { row: r }}
                        aria-label={r.mine ? undefined : playerT.open(r.name)}
                      >
                        <FramedAvatar
                          opponent={avatarOf(r.avatar)}
                          // Com moldura, o rosto encolhe para a arte (maior que ele) caber na coluna.
                          size={frame ? 30 : 40}
                          frame={frame}
                          plus={r.plus === true}
                        />
                        <span className="league-name">
                          <span {...(r.mine ? {} : CLARITY_MASK)}>
                            {r.mine ? t.you : r.name}
                          </span>
                          {r.mine && boostMin > 0 && (
                            <span className="league-boost-tag">
                              <Zap
                                size={12}
                                fill="currentColor"
                                aria-hidden="true"
                              />{" "}
                              {t.boostActiveTag(boostMin)}
                            </span>
                          )}
                        </span>
                        <span className="league-xp">{t.xpValue(r.xp)}</span>
                      </Link>
                      {actions && !r.mine && <RowActions row={r} />}
                    </li>
                    {rank === up && rank < size && r.xp > 0 && (
                      <li className="league-zone-row">
                        <span className="league-zone promo">
                          <ArrowUp size={16} aria-hidden="true" /> {t.promo}{" "}
                          <ArrowUp size={16} aria-hidden="true" />
                        </span>
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ol>
          </>
        )}
        {status === "offline" && cur.xp > 0 && (
          <p className="league-offline">{t.offline}</p>
        )}
      </section>
    </div>
  );
}

/** Desafiar e pedir amizade na linha de outro jogador do ranking. */
function RowActions({ row }: { row: LeagueEntry }) {
  const bond = useBond(row.uid);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ask = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await befriend(row.uid, "league");
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };
  const done = bond === "friend" || bond === "sent";
  return (
    <span className="league-row-actions">
      <Link
        className="league-act challenge"
        to={challengeLink(row.uid, row.name)}
        aria-label={playerT.challengeOf(row.name)}
        onClick={() => track("league_challenge")}
      >
        <Swords size={17} aria-hidden="true" />
      </Link>
      <button
        type="button"
        className={`league-act friend ${done ? "done" : ""} ${failed ? "failed" : ""}`}
        disabled={done || busy}
        aria-label={
          bond === "friend"
            ? playerT.friendsWith(row.name)
            : bond === "sent"
              ? playerT.sentTo(row.name)
              : bond === "received"
                ? playerT.acceptFriendOf(row.name)
                : playerT.addFriendOf(row.name)
        }
        title={failed ? playerT.friendError : undefined}
        onClick={() => void ask()}
      >
        {bond === "friend" ? (
          <UserCheck size={17} aria-hidden="true" />
        ) : bond === "sent" ? (
          <Check size={17} aria-hidden="true" />
        ) : (
          <UserPlus size={17} aria-hidden="true" />
        )}
      </button>
    </span>
  );
}

/**
 * Card da liga na tela inicial: emblema, posição, tempo que falta e "Ver liga"; com o grupo lido,
 * embaixo, os rivais mais perto (referência: docs/referencias/home-redesign2-chatgpt.png).
 */
export function LeagueHomeCard() {
  const player = usePlayer((s) => s.player);
  const { entries, me } = useLeague();
  const now = Date.now();
  const cur = leagueNow(player, now);
  const tier = tierOfPlayer(player, now);
  // A posição só vale com o grupo lido do servidor (sozinho, o jogador seria sempre o 1º).
  const rows = entries.length ? standings(entries, me, player, now) : [];
  const rank = rows.findIndex((r) => r.mine) + 1;
  const boostMin = useBoostMinutes();
  // Só quem tem liga para ler entra no shimmer: os outros veem "Jogue para entrar" na hora.
  // Posição e rivais em shimmer até a liga e o vídeo da tela inicial chegarem (aparecem juntos).
  const homeLoading = useHomeLoading();
  const loading = useLeagueWaits() && homeLoading;
  const rivalsLoading = loading && !!cur.seat && onlineAvailable();
  const rivals = <LeagueRivals rows={rows} week={cur.week} />;
  return (
    <section
      className={`league-card ${(rank > 0 && rows.length > 1) || rivalsLoading ? "with-rivals" : ""}`}
      aria-label={t.league(t.tiers[tier])}
      aria-busy={loading || undefined}
    >
      <div className="league-card-head">
        <Emblem tier={tier} size={48} />
        <span className="league-card-text">
          <strong>{t.league(t.tiers[tier])}</strong>
          <small>
            {loading ? (
              <span className="shimmer-line league-card-loading" />
            ) : rank > 0 ? (
              t.place(rank)
            ) : cur.xp > 0 ? (
              t.xpValue(cur.xp)
            ) : (
              t.cardJoin
            )}
            {loading ? null : boostMin > 0 ? (
              <span className="league-card-boost on">
                {" · "}
                <Zap size={13} fill="currentColor" aria-hidden="true" />{" "}
                {t.boostShort(boostMin)}
              </span>
            ) : (
              (rank > 0 || cur.xp > 0) && (
                <span className="league-card-ends">
                  {" · "}
                  <Clock3 size={13} aria-hidden="true" />{" "}
                  <span className="sr-only">
                    {t.endsShort(weekEnd(cur.week) - now)}
                  </span>
                  <span aria-hidden="true">
                    {t.leftShort(weekEnd(cur.week) - now)}
                  </span>
                </span>
              )
            )}
          </small>
        </span>
        <Link
          className="league-card-cta"
          to="/liga"
          onClick={() => track("home_league_card")}
        >
          {t.seeLeague}
        </Link>
      </div>
      {rivalsLoading ? <RivalsLoading /> : onlineAvailable() && rivals}
    </section>
  );
}

/** Os rivais em shimmer, com o mesmo tamanho dos de verdade, enquanto o grupo não chega. */
function RivalsLoading() {
  return (
    <div className="league-rivals" aria-hidden="true">
      <p className="rivals-lead shimmer-pill">&nbsp;</p>
      <h2 className="rivals-title">{playerT.rivalsTitle}</h2>
      <ul className="rivals-list">
        {Array.from({ length: RIVALS }, (_, i) => (
          <li key={i} className="rival rival-loading">
            <span className="rival-who">
              <span className="shimmer-face" />
              <span className="rival-name shimmer-line">&nbsp;</span>
              <small className="rival-xp shimmer-line">&nbsp;</small>
            </span>
            <span className="rival-challenge shimmer-pill">&nbsp;</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Quantos rivais o card da tela inicial mostra. */
export const RIVALS = 3;
export interface RivalsView {
  /** Os mais próximos do jogador no ranking, na ordem do ranking. */
  rivals: Row[];
  /** Quem estava atrás na última vez e agora está à frente (o mais perto do jogador). */
  passed?: Row;
  /** Quem está logo à frente e quanto XP de vantagem. */
  ahead?: { row: Row; xp: number };
  /** Posição do jogador (1 = lidera). */
  rank: number;
}
/**
 * Rivais do card da tela inicial a partir da classificação (com a linha "Você"): os `RIVALS` mais
 * perto do jogador, quem passou ele desde a última vez (`behindBefore`: quem estava atrás) e quem
 * está logo à frente. Sem a linha dele ou sem mais ninguém, nada.
 */
export function rivalsOf(
  rows: Row[],
  behindBefore: string[] = [],
): RivalsView | undefined {
  const mine = rows.findIndex((r) => r.mine);
  if (mine < 0 || rows.length < 2) return undefined;
  const near = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !r.mine)
    .sort((a, b) => Math.abs(a.i - mine) - Math.abs(b.i - mine) || a.i - b.i)
    .slice(0, RIVALS)
    .sort((a, b) => a.i - b.i)
    .map(({ r }) => r);
  const above = rows.slice(0, mine);
  const passed = [...above].reverse().find((r) => behindBefore.includes(r.uid));
  const next = above[above.length - 1];
  return {
    rivals: near,
    ...(passed ? { passed } : {}),
    ...(next ? { ahead: { row: next, xp: next.xp - rows[mine].xp } } : {}),
    rank: mine + 1,
  };
}

/**
 * Quem estava atrás do jogador da última vez que ele viu a tela inicial (só neste aparelho). Lido
 * uma vez por abertura do app: o aviso "passou você" continua enquanto o app está aberto.
 */
const BEHIND_KEY = "wq-league-behind";
let behindAtOpen: { week: string; uids: string[] } | undefined;
function loadBehind(week: string): string[] {
  if (behindAtOpen?.week === week) return behindAtOpen.uids;
  let uids: string[] = [];
  try {
    const saved = JSON.parse(localStorage.getItem(BEHIND_KEY) ?? "null") as {
      week?: string;
      uids?: string[];
    } | null;
    if (saved?.week === week && Array.isArray(saved.uids)) uids = saved.uids;
  } catch {
    /* Sem armazenamento: o aviso "passou você" só não aparece. */
  }
  behindAtOpen = { week, uids };
  return uids;
}
function saveBehind(week: string, uids: string[]) {
  try {
    localStorage.setItem(BEHIND_KEY, JSON.stringify({ week, uids }));
  } catch {
    /* Sem armazenamento: o aviso "passou você" só não aparece. */
  }
}

/**
 * "Rivais da sua liga", dentro do card da liga na tela inicial (referências:
 * docs/referencias/amizade-liga-home-chatgpt.png e home-redesign2-chatgpt.png): os jogadores mais
 * perto no ranking, cada um com Desafiar, e um destaque para quem passou o jogador ou está logo à
 * frente.
 */
function LeagueRivals({ rows, week }: { rows: Row[]; week: string }) {
  const behind = loadBehind(week);
  const view = rivalsOf(rows, behind);
  const mineAt = rows.findIndex((r) => r.mine);
  const behindNow =
    mineAt < 0
      ? ""
      : rows
          .slice(mineAt + 1)
          .map((r) => r.uid)
          .join(",");
  useEffect(() => {
    if (mineAt >= 0) saveBehind(week, behindNow ? behindNow.split(",") : []);
  }, [week, behindNow, mineAt]);
  if (!view) return null;
  const lead = view.passed
    ? playerT.rivalPassed(view.passed.name)
    : view.ahead && view.ahead.xp > 0
      ? playerT.rivalAhead(view.ahead.row.name, view.ahead.xp)
      : view.rank === 1
        ? playerT.rivalLeading
        : undefined;
  return (
    <div className="league-rivals">
      {lead && (
        <p
          className={`rivals-lead ${view.passed ? "passed" : ""}`}
          {...CLARITY_MASK}
        >
          <Swords size={15} aria-hidden="true" /> {lead}
        </p>
      )}
      <h2 className="rivals-title">{playerT.rivalsTitle}</h2>
      <ul className="rivals-list" aria-label={playerT.rivalsTitle}>
        {view.rivals.map((r) => {
          const frame = isFrameId(r.frame) ? r.frame : undefined;
          return (
            <li key={r.uid} className="rival">
              <Link
                className="rival-who"
                to={`/jogador/${r.uid}`}
                state={{ row: r }}
                aria-label={playerT.open(r.name)}
              >
                <FramedAvatar
                  opponent={avatarOf(r.avatar)}
                  size={frame ? 22 : 28}
                  frame={frame}
                  plus={r.plus === true}
                />
                <span className="rival-name" {...CLARITY_MASK}>
                  {r.name}
                </span>
                <small className="rival-xp">{playerT.rivalXp(r.xp)}</small>
              </Link>
              <Link
                className="rival-challenge"
                to={challengeLink(r.uid, r.name)}
                aria-label={playerT.challengeOf(r.name)}
                onClick={() =>
                  track("home_rival_challenge", {
                    passed: view.passed?.uid === r.uid ? 1 : 0,
                  })
                }
              >
                <Swords size={15} aria-hidden="true" /> {playerT.challengeShort}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Folha "Fim da semana" na tela inicial, com o resultado que acabou de chegar (as moedas já foram
 * pagas ao ler). Espera a recompensa diária do dia, para não abrir duas janelas juntas.
 */
export function LeagueResultFlow() {
  const result = useLeague((s) => s.result);
  const clear = useLeague((s) => s.set);
  const player = usePlayer((s) => s.player);
  const dailyDone =
    player.tutorialDone && rewardOf(player.loginReward, today()).claimed;
  const [played, setPlayed] = useState(false);
  useEffect(() => {
    if (!result || !dailyDone || played) return;
    setPlayed(true);
    if (result.moved === "up" || result.coins > 0) {
      playSfx(player.sound, "win");
      buzz(player.vibration, "win");
    }
  }, [result, dailyDone, played, player.sound, player.vibration]);
  if (!result || !dailyDone) return null;
  const tier = result.tier;
  const lead =
    result.moved === "up"
      ? t.resultUp
      : result.moved === "down"
        ? t.resultDown
        : t.resultStay;
  return (
    <div className="swap-backdrop result-backdrop league-backdrop">
      <motion.div
        className={`swap-dialog result-dialog league-dialog ${result.moved}`}
        role="dialog"
        aria-modal="true"
        aria-label={t.weekOver}
        initial={player.animations ? { opacity: 0, scale: 0.85, y: 16 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      >
        {result.moved === "up" && (
          <span className="result-rays" aria-hidden="true" />
        )}
        <h2>{t.weekOver}</h2>
        <p className="league-ribbon">
          {lead}{" "}
          <b>
            {t.league(t.tiers[tier])}
            {result.moved === "up" ? "!" : ""}
          </b>
        </p>
        {result.moved === "up" && (
          <span className="league-confetti" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <i key={i} />
            ))}
          </span>
        )}
        <span className="league-trophy">
          <Emblem tier={tier} size={150} />
        </span>
        <p className="league-finished">{t.finished(result.rank)}</p>
        {result.coins > 0 && (
          <p className="league-coins">
            <img src="/art/loja/moedas.webp" alt="" draggable={false} />
            {t.coins(result.coins)}
          </p>
        )}
        {result.moved === "down" && (
          <p className="league-down-note">{t.resultDownNote}</p>
        )}
        <button
          type="button"
          className="button primary league-continue"
          autoFocus
          onClick={() => clear({ result: undefined })}
        >
          {t.continue}
        </button>
      </motion.div>
    </div>
  );
}
