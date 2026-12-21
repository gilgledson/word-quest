/**
 * Música de fundo ("Where the River Bends"): toca em loop enquanto o app está visível e a opção
 * Música está ligada. Navegadores e o WebView do Android só liberam o som depois de um toque,
 * então o primeiro toque do jogador chama `resumeMusic`.
 */
import { Capacitor } from "@capacitor/core";
export const MUSIC_SRC = "/audio/where-the-river-bends.mp3";
const VOLUME = 0.35;
let audio: HTMLAudioElement | null = null;
let wanted = false;
/** Anúncio de portal na tela: a música fica parada até ele acabar (holdMusic). */
let held = false;
const element = () => {
  if (!audio && typeof Audio !== "undefined") {
    audio = new Audio(MUSIC_SRC);
    audio.loop = true;
    audio.volume = VOLUME;
    // No app o arquivo já está no aparelho; no navegador (4 MB) só baixa quando for tocar.
    audio.preload = Capacitor.isNativePlatform() ? "auto" : "none";
  }
  return audio;
};
const play = () => {
  const a = element();
  if (!a || !wanted || held || document.visibilityState !== "visible") return;
  try {
    void a.play()?.catch(() => {
      /* Bloqueado até o primeiro toque; resumeMusic tenta de novo. */
    });
  } catch {
    /* A música é opcional. */
  }
};
export function setMusic(on: boolean) {
  wanted = on;
  if (on) play();
  else audio?.pause();
}
/** Anúncio de portal começou (true) ou acabou (false): a música para e volta. */
export function holdMusic(on: boolean) {
  held = on;
  if (on) audio?.pause();
  else play();
}
/** Chamado a cada toque: retoma a música se ela devia estar tocando e está parada. */
export function resumeMusic() {
  if (wanted && audio?.paused !== false) play();
}
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") play();
    else audio?.pause();
  });
