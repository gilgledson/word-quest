/**
 * Vídeo de tela cheia (intersticial do AdMob) entre partidas: a cada 3 partidas terminadas, sem limite
 * prático por dia, com 3 min entre um e outro, para todos (regra em game/adBreak). O SDK (consentimento e início)
 * é o mesmo do vídeo premiado (`startRewarded`). No navegador de desenvolvimento o vídeo é
 * simulado; na web publicada não há vídeo.
 *
 * Medição: `ad_break_due` (era hora do vídeo), `ad_break_shown` / `ad_break_closed` (com os segundos
 * na tela, e `nth`: o número do vídeo no dia) e `ad_break_unavailable` (sem vídeo para mostrar; na
 * carga, com o `code` e o `reason` do SDK e a tentativa; `not_ready` com `code: loading` se ainda
 * estava carregando).
 * A propriedade de usuário `ad_test` vira "todos" (fim do teste A/B de 2/12 a 4/12/2026).
 */
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { today } from "../data/catalog";
import {
  AD_BREAK,
  adBreakDue,
  adBreakSoon,
  countDuel,
  markShown,
} from "../game/adBreak";
import { adFree, plusNudgeDue } from "../game/premium";
import { openPremium, premiumOnSale, usePremium } from "./premium";
import { playDays } from "./review";
import { usePlayer } from "../stores/player";
import { interstitialEnabled, interstitialUnit } from "./adsConfig";
import { startRewarded } from "./rewardedAds";
import { setUserProperty, track } from "./telemetry";
import { rewardedT as t } from "../i18n/screens";
import { mediationAvailable, mediationBreakDriver } from "./mediation";

/** Quem toca o vídeo: o AdMob no Android, a simulação no navegador (e um falso nos testes). */
export interface BreakDriver {
  /** Carrega um vídeo; `false` se não veio nenhum. */
  load(): Promise<boolean>;
  /** Mostra o vídeo carregado; termina quando a pessoa fecha (ou se falhar). */
  show(): Promise<{ shown: boolean; reason?: string }>;
}

const native = () => Capacitor.isNativePlatform();
const canSimulate = () =>
  !native() &&
  typeof location !== "undefined" &&
  (import.meta.env.DEV ||
    ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname));

function admobDriver(): BreakDriver {
  const plugin = () => import("@capacitor-community/admob");
  return {
    async load() {
      if (!Capacitor.isPluginAvailable("AdMob")) return false;
      const { AdMob } = await plugin();
      await AdMob.prepareInterstitial(interstitialUnit());
      return true;
    },
    async show() {
      const { AdMob, InterstitialAdPluginEvents: E } = await plugin();
      const handles: PluginListenerHandle[] = [];
      return new Promise((resolve) => {
        let done = false;
        const finish = (r: { shown: boolean; reason?: string }) => {
          if (done) return;
          done = true;
          handles.forEach((h) => void h.remove());
          resolve(r);
        };
        void (async () => {
          handles.push(
            await AdMob.addListener(E.Dismissed, () => finish({ shown: true })),
            await AdMob.addListener(E.FailedToShow, () =>
              finish({ shown: false, reason: "show_failed" }),
            ),
          );
          AdMob.showInterstitial().catch(() =>
            finish({ shown: false, reason: "show_failed" }),
          );
        })().catch(() => finish({ shown: false, reason: "show_failed" }));
      });
    },
  };
}

/** Vídeo simulado (desenvolvimento): uma tela por cima com o botão de fechar. */
function simDriver(): BreakDriver {
  return {
    load: async () => true,
    show: () =>
      new Promise((resolve) => {
        const box = document.createElement("div");
        box.className = "rewarded-sim";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.setAttribute("aria-label", t.simTitle);
        box.innerHTML = `<div class="rewarded-sim-card"><b></b><button type="button" class="button primary"></button></div>`;
        box.querySelector("b")!.textContent = t.simTitle;
        const close = box.querySelector("button")!;
        close.textContent = t.simClose;
        close.onclick = () => {
          box.remove();
          resolve({ shown: true });
        };
        document.body.append(box);
        close.focus();
      }),
  };
}

let driver: BreakDriver | undefined;
let loaded: Promise<boolean> | undefined;
/** Quando o vídeo carregado ficou pronto (o AdMob descarta vídeos com mais de 1 hora). */
let readyAt = 0;
let busy = false;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

/** Vídeo carregado há mais que isso é carregado de novo (o do AdMob vence em 1 hora). */
export const BREAK_STALE_MS = 55 * 60_000;
/** Novas tentativas em segundo plano depois de uma carga que falhou. */
export const BREAK_RETRY_MS = [30_000, 120_000, 300_000] as const;
/** Quanto a saída do resultado espera um vídeo que ainda está carregando. */
export const BREAK_WAIT_MS = 1500;

/** Troca quem toca o vídeo (testes) e esquece o vídeo carregado. */
export function setBreakDriver(d: BreakDriver | undefined) {
  driver = d;
  loaded = undefined;
  readyAt = 0;
  busy = false;
  retries = 0;
  clearTimeout(retryTimer);
  retryTimer = undefined;
}

/** Ainda vale ter um vídeo de tela cheia carregado (opção ligada, sem "Sem anúncios", limite do dia). */
function wantsBreak() {
  if (!interstitialEnabled()) return false;
  const p = usePlayer.getState().player;
  if (adFree(p)) return false;
  const s = p.adBreak;
  return !s || s.date !== today() || s.shown < AD_BREAK.maxPerDay;
}

/**
 * Carrega o vídeo com antecedência (um de cada vez). Se falhar, tenta de novo sozinho em 30 s, 2 min
 * e 5 min, para o vídeo estar pronto na próxima saída do resultado. Um vídeo pronto há quase 1 hora
 * é trocado por um novo.
 */
function preload() {
  if (!interstitialEnabled()) return;
  driver ??= native()
    ? mediationAvailable()
      ? mediationBreakDriver()
      : admobDriver()
    : canSimulate()
      ? simDriver()
      : undefined;
  const d = driver;
  if (!d) return;
  if (loaded && readyAt && Date.now() - readyAt > BREAK_STALE_MS) {
    loaded = undefined;
    readyAt = 0;
  }
  if (loaded) return;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  const attempt = retries;
  const current = (async () => {
    await startRewarded();
    return d.load();
  })()
    .catch((e: unknown) => {
      const err = (e ?? {}) as { code?: unknown; message?: unknown };
      track("ad_break_unavailable", {
        step: "load",
        code: err.code === undefined ? "none" : String(err.code),
        reason: (typeof err.message === "string"
          ? err.message
          : String(e ?? "")
        ).slice(0, 90),
        attempt,
      });
      return false;
    })
    .then((ok) => {
      if (loaded !== current) return ok;
      if (ok) {
        readyAt = Date.now();
        retries = 0;
        return true;
      }
      loaded = undefined;
      const wait = BREAK_RETRY_MS[retries];
      if (wait !== undefined && wantsBreak()) {
        retries++;
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          if (wantsBreak()) preload();
        }, wait);
      }
      return false;
    });
  loaded = current;
}

/** O vídeo que está carregando, esperado no máximo `ms` (sem resposta a tempo, vale `false`). */
function readyWithin(ms: number) {
  const p = loaded;
  if (!p) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const t = setTimeout(() => resolve(false), ms);
    void p.then((ok) => {
      clearTimeout(t);
      resolve(ok);
    });
  });
}

/**
 * Conta uma partida terminada (fora do tutorial). Carrega o vídeo quando faltar uma partida (ou já
 * for a hora), para ele estar pronto ao sair do resultado.
 */
export function noteDuelEnd() {
  const day = today();
  usePlayer
    .getState()
    .update((p) => ({ ...p, adBreak: countDuel(p.adBreak, day) }));
  // Fim do teste A/B: todos veem o vídeo (os relatórios separam o antes e o depois).
  setUserProperty("ad_test", "todos");
  // "Sem anúncios" e Plus: nada de vídeo de tela cheia.
  if (adFree(usePlayer.getState().player)) return;
  if (adBreakSoon(usePlayer.getState().player.adBreak, day)) preload();
}

/**
 * Ao sair da tela de resultado: se for a hora (ver `adBreakDue`), toca o vídeo. Anota o vídeo do
 * dia só quando ele foi mostrado; sem vídeo carregado (ou se falhar), tenta de novo na próxima
 * saída.
 */
export async function playAdBreakIfDue() {
  if (busy || !interstitialEnabled()) return;
  if (adFree(usePlayer.getState().player)) return;
  const day = today();
  const s = usePlayer.getState().player.adBreak;
  if (!adBreakDue(s, day)) return;
  track("ad_break_due", { duels: s!.duels, nth: s!.shown + 1 });
  preload();
  // Só espera um instante: um vídeo que chega depois abriria já dentro da próxima partida. Sem
  // vídeo agora, a carga segue (e tenta de novo) para a próxima saída.
  const ok = await readyWithin(BREAK_WAIT_MS);
  const d = driver;
  if (!ok || !d) {
    track("ad_break_unavailable", {
      step: "not_ready",
      code: loaded ? "loading" : "none",
    });
    return;
  }
  busy = true;
  const started = Date.now();
  track("ad_break_shown", { duels: s!.duels, nth: s!.shown + 1 });
  const r = await d
    .show()
    .catch(() => ({ shown: false, reason: "show_failed" }));
  loaded = undefined;
  readyAt = 0;
  busy = false;
  if (r.shown) {
    usePlayer
      .getState()
      .update((p) =>
        p.adBreak ? { ...p, adBreak: markShown(p.adBreak, day) } : p,
      );
    track("ad_break_closed", {
      seconds: Math.round((Date.now() - started) / 1000),
    });
    // Depois do vídeo, uma vez por dia: o convite do Plus (sem anúncios).
    const pl = usePlayer.getState().player;
    if (
      premiumOnSale(usePremium.getState()) &&
      plusNudgeDue(pl, day, playDays(pl))
    ) {
      usePlayer.getState().update((p) => ({ ...p, plusNudge: day }));
      openPremium("tela_cheia");
    }
  } else
    track("ad_break_unavailable", { step: "show", code: r.reason ?? "none" });
  // O próximo vídeo já começa a carregar, para estar pronto na próxima vez.
  if (wantsBreak()) preload();
}
