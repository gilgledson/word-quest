/** Textos do vídeo "Como jogar" com a Lia (oferta antes da 1ª partida e player). */
import { texts } from "./index";

export const videoText = texts({
  pt: {
    region: "Vídeo: como jogar",
    title: "Primeira vez aqui?",
    body: (s: number) =>
      `A Lia mostra como se joga em ${s < 60 ? `${s} segundos` : "1 minutinho"}.`,
    watch: "Assistir vídeo",
    skip: "Pular, quero jogar",
    close: "Pular vídeo",
    play: "Tocar o vídeo",
    failed: "O vídeo não carregou. Vamos jogar!",
    settingsButton: "Vídeo: como jogar",
  },
  en: {
    region: "Video: how to play",
    title: "First time here?",
    body: (s: number) =>
      `Lia shows you how to play in ${s < 60 ? `${s} seconds` : "about a minute"}.`,
    watch: "Watch video",
    skip: "Skip, let me play",
    close: "Skip video",
    play: "Play the video",
    failed: "The video didn't load. Let's play!",
    settingsButton: "Video: how to play",
  },
  es: {
    region: "Video: cómo jugar",
    title: "¿Primera vez aquí?",
    body: (s: number) =>
      `Lia te enseña a jugar en ${s < 60 ? `${s} segundos` : "un minutito"}.`,
    watch: "Ver video",
    skip: "Saltar, quiero jugar",
    close: "Saltar video",
    play: "Reproducir el video",
    failed: "El video no cargó. ¡A jugar!",
    settingsButton: "Video: cómo jugar",
  },
});
