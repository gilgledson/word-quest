/**
 * Perfil público do jogador (plano: docs/planos/perfil-jogador.md): o resumo que outros jogadores
 * veem ao tocar no nome dele na liga. Vai para `profiles/{uid}` pelo mesmo servidor (e login
 * anônimo) da liga; só é enviado por quem já está na liga.
 */
import { builderEnabled } from "./featureFlags";
import { weekOf } from "../../functions/league.js";
import { levels } from "../data/catalog";
import { wordsFoundCount } from "../game/chest";
import { leagueNow } from "../game/league";
import { isPlus } from "../game/premium";
import { deviceCountry } from "../game/region";
import { serverLang } from "../i18n";
import {
  leagueAvailable,
  leagueBackend,
  type PublicProfile,
  type PublicProfileInput,
} from "./league";
import type { Player } from "./repository";

/** Intervalo mínimo entre dois envios do perfil. */
export const PROFILE_GAP_MS = 60_000;

/** O perfil público a partir do jogador (só o que pode ser mostrado a outros). */
export function profileOf(p: Player, now = Date.now()): PublicProfileInput {
  const cur = leagueNow(p, now);
  const country = deviceCountry();
  return {
    name: (p.name.trim() || "?").slice(0, 30),
    avatar: p.avatar.slice(0, 40),
    ...(p.frame ? { frame: p.frame.slice(0, 40) } : {}),
    ...(isPlus(p, now) ? { plus: true } : {}),
    tier: cur.seat?.tier ?? p.leagueTier ?? "bronze",
    week: cur.week,
    xp: cur.xp,
    ...(country ? { country } : {}),
    lang: serverLang(),
    duelWins: Object.values(p.duels).filter((r) => r === "win").length,
    words: wordsFoundCount(p.wordsFound),
    levels: levels.filter((l) => (p.stars[l.id] ?? 0) > 0).length,
    // O app abre o Construtor de Palavras: dá para receber convite dele (Function builderCreate).
    ...(builderEnabled() ? { caps: { builder: true } } : {}),
  };
}

/** XP da semana do perfil: o de uma semana que já acabou vale zero. */
export const profileWeekXp = (p: Pick<PublicProfile, "week" | "xp">) =>
  p.week === weekOf(Date.now()) ? p.xp : 0;

let lastSent = "";
let lastAt = -Infinity;
let timer: ReturnType<typeof setTimeout> | undefined;
let sending: Promise<void> | undefined;

/**
 * Envia o perfil se ele mudou desde o último envio (no máximo um a cada `PROFILE_GAP_MS`; o que
 * chegar antes disso sai quando o intervalo acaba).
 */
export function syncProfile(get: () => Player, now = Date.now): void {
  if (!leagueAvailable()) return;
  const p = get();
  if (!p.league && !p.leagueTier) return; // só quem já entrou na liga aparece para os outros
  const key = JSON.stringify(profileOf(p, now()));
  if (key === lastSent || sending) return;
  const wait = lastAt + PROFILE_GAP_MS - now();
  if (wait > 0) {
    clearTimeout(timer);
    timer = setTimeout(() => syncProfile(get, now), wait);
    return;
  }
  sending = (async () => {
    try {
      const b = await leagueBackend();
      const row = profileOf(get(), now());
      await b.sendProfile?.(row);
      lastSent = JSON.stringify(row);
      lastAt = now();
    } catch {
      /* Sem internet ou recusado: tenta de novo na próxima mudança. */
    } finally {
      sending = undefined;
    }
  })();
}

/** Perfil público de outro jogador (`null` se ele ainda não tem, ou sem conexão). */
export async function loadProfile(uid: string): Promise<PublicProfile | null> {
  if (!leagueAvailable()) return null;
  const b = await leagueBackend();
  return (await b.profile?.(uid)) ?? null;
}

/** Só para testes. */
export function resetProfileSync() {
  lastSent = "";
  lastAt = -Infinity;
  clearTimeout(timer);
  timer = undefined;
  sending = undefined;
}
