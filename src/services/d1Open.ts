/**
 * Evento `d1_open` (18/12/2026): o jogador abriu o app no dia seguinte ao da instalação, antes de
 * jogar. É o D1 medido no próprio app, para virar meta de campanha (GA4, Google Ads, Meta e
 * AppsFlyer). Confere na abertura e quando o app volta do segundo plano (aberto de um dia para o outro).
 */
import { today } from "../data/catalog";
import { d1OpenExpired, d1OpenParams, withMilestone } from "../game/funnel";
import { usePlayer } from "../stores/player";
import { track } from "./telemetry";

export function checkD1Open(day = today()) {
  const { player, update } = usePlayer.getState();
  const params = d1OpenParams(player, day);
  if (params) {
    track("d1_open", params);
    update((p) => withMilestone(p, "d1_open"));
  } else if (d1OpenExpired(player, day))
    // Passou do dia 1 sem abrir: anota o marco sem evento, para não conferir mais.
    update((p) => withMilestone(p, "d1_open"));
}

let started = false;
export function startD1Open() {
  checkD1Open();
  if (started || typeof document === "undefined") return;
  started = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkD1Open();
  });
}
