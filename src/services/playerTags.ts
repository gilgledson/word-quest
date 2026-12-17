/**
 * Etiquetas do jogador para filtrar as gravações do Clarity e cruzar com o GA4 (17/12/2026):
 * - `wq_id`: código aleatório do aparelho (sem dado pessoal), propriedade de usuário no GA4 e ID de
 *   usuário no Clarity: no GA4 acha quem não voltou; no Clarity, a gravação dele;
 * - `origem`: de onde veio a instalação (referrer da Play Store), lida uma vez e guardada;
 * - `fases` e `dia_de_jogo`: faixas de progresso, para comparar novato com quem já joga.
 */
import { today } from "../data/catalog";
import { daysSinceFirstDuel } from "../game/funnel";
import type { Player } from "./repository";
import { clarityTag, clarityUser } from "./clarity";
import { readInstallReferrer } from "./links";
import { setUserProperty } from "./telemetry";

const ID_KEY = "wq-anon";
const ORIGIN_KEY = "wq-origem";

/** Código aleatório do aparelho (some se o app for reinstalado ou os dados apagados). */
export function anonId(): string {
  try {
    const saved = localStorage.getItem(ID_KEY);
    if (saved) return saved;
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    localStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return "";
  }
}

/** Origem da instalação pelo referrer da Play Store (Meta, Google Ads, orgânico, site, convite). */
export function originOf(referrer: string | undefined): string {
  if (!referrer) return "desconhecida";
  const q = new URLSearchParams(referrer);
  const source = (q.get("utm_source") ?? "").toLowerCase();
  const medium = (q.get("utm_medium") ?? "").toLowerCase();
  if (q.get("sala")) return "convite";
  if (q.get("gclid") || q.get("gbraid") || q.get("wbraid")) return "google_ads";
  if (/facebook|instagram|^fb|^ig$|meta/.test(source)) return "meta";
  if (source === "web" || source === "site") return "site";
  if (source === "google-play" && medium === "organic") return "organico";
  if (source.startsWith("google") && /cpc|ads|paid/.test(medium))
    return "google_ads";
  if (/appodeal|applovin|unity|ironsource|mintegral/.test(source))
    return "rede_anuncios";
  return source ? "outra" : "desconhecida";
}

async function installOrigin(): Promise<string> {
  try {
    const saved = localStorage.getItem(ORIGIN_KEY);
    if (saved) return saved;
  } catch {
    /* segue para o referrer */
  }
  const referrer = await readInstallReferrer().catch(() => undefined);
  // Sem plugin (versão antiga ou navegador) não guarda: tenta de novo numa versão nova.
  if (referrer === undefined) return "desconhecida";
  const origin = originOf(referrer);
  try {
    localStorage.setItem(ORIGIN_KEY, origin);
  } catch {
    /* tudo bem: lê de novo na próxima abertura */
  }
  return origin;
}

/** Faixa de fases vencidas: 0, 1-3, 4-10, 11+. */
export function levelsBucket(p: Pick<Player, "stars">): string {
  const n = Object.values(p.stars ?? {}).filter((s) => s > 0).length;
  return n === 0 ? "0" : n <= 3 ? "1-3" : n <= 10 ? "4-10" : "11+";
}

/** Dia de jogo desde o primeiro duelo terminado: novo (ainda não terminou), 0, 1, 2-6, 7+. */
export function playDayBucket(
  p: Pick<Player, "firstDuelDay">,
  day = today(),
): string {
  if (!p.firstDuelDay) return "novo";
  const d = daysSinceFirstDuel(p, day) ?? 0;
  return d === 0 ? "0" : d === 1 ? "1" : d <= 6 ? "2-6" : "7+";
}

/** Na abertura, depois do Clarity ligar: ID, faixas e, quando chegar, a origem. */
export function applyPlayerTags(p: Player) {
  const id = anonId();
  if (id) {
    setUserProperty("wq_id", id);
    clarityUser(id);
  }
  clarityTag("fases", levelsBucket(p));
  clarityTag("dia_de_jogo", playDayBucket(p));
  void installOrigin().then((origin) => clarityTag("origem", origin));
}
