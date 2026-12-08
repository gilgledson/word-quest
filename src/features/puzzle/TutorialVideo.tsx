import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, X } from "lucide-react";
import { lang, type Lang } from "../../i18n";
import { videoText as t } from "../../i18n/tutorialVideo";
import { track } from "../../services/telemetry";

/**
 * Vídeo "Como jogar": a apresentadora Lia (Google Flow) explica a partida sobre a gravação real da
 * fase 1. Fica no Firebase Hosting (não pesa no app nem na atualização ao vivo); roteiro em
 * docs/video-tutorial/roteiro.md, montagem em scripts/montar-video-tutorial.sh.
 */
const BASE: string =
  import.meta.env.VITE_VIDEO_BASE ?? "https://wordquest-online.web.app/video/";
/** Idiomas com vídeo pronto (os outros seguem só com o tutorial guiado). */
const READY: Partial<Record<Lang, { file: string; seconds: number }>> = {
  pt: { file: "como-jogar-pt-v1.mp4", seconds: 80 },
  es: { file: "como-jogar-es-v1.mp4", seconds: 80 },
  en: { file: "como-jogar-en-v1.mp4", seconds: 80 },
};
export const tutorialVideo = () => {
  const v = READY[lang()];
  return v
    ? { src: BASE + v.file, poster: BASE + "lia-v1.jpg", ...v }
    : undefined;
};
export const hasTutorialVideo = () => !!tutorialVideo();

export type VideoEnd = "skip_offer" | "skip_playing" | "complete" | "error";
interface Props {
  /** "offer": pergunta antes (1ª partida); "play": toca direto (Ajustes). */
  start: "offer" | "play";
  /** De onde veio, para a medição. */
  source: "first_match" | "settings";
  onDone: (end: VideoEnd) => void;
}

/** Oferta "Assistir ou pular" e o player em tela cheia, com "Pular" sempre à mão. */
export function TutorialVideo({ start, source, onDone }: Props) {
  const video = tutorialVideo();
  const [mode, setMode] = useState<"offer" | "play">(start);
  const [failed, setFailed] = useState(false);
  // O aparelho barrou o autoplay com som: um toque no botão grande começa.
  const [needsTap, setNeedsTap] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  const done = useRef(false);
  const finish = (end: VideoEnd) => {
    if (done.current) return;
    done.current = true;
    const el = ref.current;
    track(`tutorial_video_${end}`, {
      source,
      seconds: el ? Math.round(el.currentTime) : 0,
      duration: el && el.duration ? Math.round(el.duration) : 0,
    });
    onDone(end);
  };
  useEffect(() => {
    track(start === "offer" ? "tutorial_video_offer" : "tutorial_video_start", {
      source,
    });
    // Só na montagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Sem vídeo neste idioma: nada a mostrar.
  useEffect(() => {
    if (!video) onDone("error");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Falhou ao carregar (sem internet, servidor): avisa e segue para o jogo.
  useEffect(() => {
    if (!failed) return;
    const id = window.setTimeout(() => finish("error"), 1800);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed]);
  if (!video) return null;

  const watch = () => {
    track("tutorial_video_start", { source });
    setMode("play");
  };
  return createPortal(
    <div
      className={`tutorial-video ${mode}`}
      role="dialog"
      aria-modal="true"
      aria-label={t.region}
    >
      {mode === "offer" ? (
        <div className="tutorial-video-card">
          <button className="tutorial-video-thumb" onClick={watch}>
            <img src={video.poster} alt="" />
            <span className="tutorial-video-play" aria-hidden="true">
              <Play size={30} fill="currentColor" />
            </span>
            <span className="tutorial-video-len">
              {Math.floor(video.seconds / 60)}:
              {String(video.seconds % 60).padStart(2, "0")}
            </span>
          </button>
          <h2>{t.title}</h2>
          <p>{t.body(video.seconds)}</p>
          <button className="tutorial-video-watch" onClick={watch} autoFocus>
            <Play size={18} fill="currentColor" /> {t.watch}
          </button>
          <button
            className="tutorial-video-skip"
            onClick={() => finish("skip_offer")}
          >
            {t.skip}
          </button>
        </div>
      ) : (
        <>
          <video
            ref={ref}
            src={video.src}
            poster={video.poster}
            playsInline
            controls={false}
            preload="auto"
            onLoadedData={(e) =>
              e.currentTarget.play().catch(() => setNeedsTap(true))
            }
            onPlay={() => setNeedsTap(false)}
            onEnded={() => finish("complete")}
            onError={() => setFailed(true)}
            onClick={(e) => {
              const v = e.currentTarget;
              if (v.paused) void v.play();
              else v.pause();
            }}
          />
          {needsTap && !failed && (
            <button
              className="tutorial-video-tap"
              onClick={() => void ref.current?.play()}
              aria-label={t.play}
            >
              <Play size={44} fill="currentColor" />
            </button>
          )}
          {failed && <p className="tutorial-video-failed">{t.failed}</p>}
          <button
            className="tutorial-video-close"
            onClick={() => finish("skip_playing")}
            aria-label={t.close}
          >
            {t.close.split(" ")[0]} <X size={18} />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
