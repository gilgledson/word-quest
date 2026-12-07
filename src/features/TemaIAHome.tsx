import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { temaIAT as t } from "../i18n/temaIA";
import { track } from "../services/telemetry";
import {
  marcarHomeVisto,
  temaIAAvailable,
  useTemasIA,
} from "../services/temaIA";
import { useBannerFits } from "./HomeCards";

/** O aviso do Crie seu tema na tela inicial está de pé? Até o jogador abrir o recurso ou fechar. */
export function useTemaIAHomeUp(): boolean {
  const visto = useTemasIA((s) => s.homeVisto || s.temas.length > 0);
  return temaIAAvailable() && !visto;
}

/**
 * Aviso do recurso novo na tela inicial, no lugar do banner do vídeo (que vira o botão flutuante).
 * Arte gerada no ChatGPT (public/art/tema-ia/banner.webp). Some quando o jogador abre o Crie seu
 * tema ou fecha o aviso.
 */
export function TemaIAHomeBanner() {
  const navigate = useNavigate();
  const show = useTemaIAHomeUp();
  const { ref, fits } = useBannerFits(show);
  useEffect(() => {
    if (show && fits) track("tema_ia_home_shown");
  }, [show, fits]);
  if (!show) return null;
  return (
    <section
      ref={ref}
      className={`home-video-card home-tema-card${fits ? "" : " measuring"}`}
      aria-label={t.title}
      aria-hidden={fits ? undefined : true}
    >
      <span className="home-card-text">
        <b className="home-tema-tag">{t.homeTag}</b>
        <strong>{t.title}</strong>
        <small>{t.homeSub}</small>
      </span>
      <button
        type="button"
        className="home-tema-cta"
        disabled={!fits}
        onClick={() => {
          track("tema_ia_home_click");
          navigate("/casual/tema");
        }}
      >
        {t.homeCta}
      </button>
      <img
        className="home-tema-art"
        src="/art/tema-ia/banner.webp"
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <button
        type="button"
        className="home-tema-close"
        aria-label={t.homeClose}
        disabled={!fits}
        onClick={() => {
          track("tema_ia_home_closed");
          marcarHomeVisto();
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </section>
  );
}
