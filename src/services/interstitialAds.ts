/**
 * Vídeo de tela cheia (intersticial do AdMob) do teste de tolerância: depois do 3º duelo do dia,
 * uma vez por dia, só para o grupo "video" (regra em game/adBreak). O SDK (consentimento e início)
 * é o mesmo do vídeo premiado (`startRewarded`). No navegador de desenvolvimento o vídeo é
 * simulado; na web publicada não há vídeo.
 *
 * Medição: `ad_break_due` (era hora do vídeo), `ad_break_shown` / `ad_break_closed` (com os segundos
 * na tela) e `ad_break_unavailable` (sem vídeo para mostrar). O grupo vai como propriedade de
 * usuário `ad_test`, para comparar retenção e duelos entre "video" e "controle".
 */
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { today } from "../data/catalog";
import {
  adBreakDue,
  countDuel,
  markShown,
  type AdBreakState,
} from "../game/adBreak";
import { usePlayer } from "../stores/player";
import { interstitialEnabled, interstitialUnit } from "./adsConfig";
import { startRewarded } from "./rewardedAds";
import { setUserProperty, track } from "./telemetry";
import { rewardedT as t } from "../i18n/screens";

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
let busy = false;

/** Troca quem toca o vídeo (testes) e esquece o vídeo carregado. */
export function setBreakDriver(d: BreakDriver | undefined) {
  driver = d;
  loaded = undefined;
  busy = false;
}

/** Carrega o vídeo com antecedência (uma vez; se falhar, tenta de novo na próxima chamada). */
function preload() {
  if (!interstitialEnabled()) return;
  driver ??= native() ? admobDriver() : canSimulate() ? simDriver() : undefined;
  const d = driver;
  if (!d || loaded) return;
  loaded = (async () => {
    await startRewarded();
    return d.load();
  })().catch((e: unknown) => {
    const err = (e ?? {}) as { code?: unknown };
    track("ad_break_unavailable", {
      step: "load",
      code: err.code === undefined ? "none" : String(err.code),
    });
    loaded = undefined;
    return false;
  });
}

/** Mede o grupo do teste (propriedade de usuário), para comparar os dois lados nos relatórios. */
function markGroup(s: AdBreakState | undefined) {
  if (s) setUserProperty("ad_test", s.group);
}

/**
 * Conta um duelo terminado (fora do tutorial). No grupo "video", carrega o vídeo quando faltar um
 * duelo (ou já for a hora), para ele estar pronto ao sair do resultado.
 */
export function noteDuelEnd() {
  const day = today();
  usePlayer
    .getState()
    .update((p) => ({ ...p, adBreak: countDuel(p.adBreak, day) }));
  const s = usePlayer.getState().player.adBreak;
  markGroup(s);
  if (s?.group === "video" && s.date === day && s.duels >= 2 && s.shown < 1)
    preload();
}

/**
 * Ao sair da tela de resultado: se for a hora (ver `adBreakDue`), toca o vídeo. Anota o vídeo do
 * dia só quando ele foi mostrado; sem vídeo carregado (ou se falhar), tenta de novo na próxima
 * saída.
 */
export async function playAdBreakIfDue() {
  if (busy || !interstitialEnabled()) return;
  const day = today();
  const s = usePlayer.getState().player.adBreak;
  if (!adBreakDue(s, day)) return;
  track("ad_break_due", { duels: s!.duels });
  preload();
  const ok = loaded ? await loaded : false;
  const d = driver;
  if (!ok || !d) {
    track("ad_break_unavailable", { step: "not_ready", code: "none" });
    return;
  }
  busy = true;
  const started = Date.now();
  track("ad_break_shown", { duels: s!.duels });
  const r = await d
    .show()
    .catch(() => ({ shown: false, reason: "show_failed" }));
  loaded = undefined;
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
  } else
    track("ad_break_unavailable", { step: "show", code: r.reason ?? "none" });
}
