import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { onlineText as T } from "../i18n/online";
import { track } from "../services/telemetry";
import { useBannerFits } from "./HomeCards";

/**
 * Divulga o duelo por turnos contra pessoas na tela inicial, sempre, no lugar do banner do vídeo
 * (que vira o botão flutuante). Partidas por turnos trazem o jogador de volta (o aviso "sua vez").
 * Tomou o lugar do aviso do Crie seu tema (14/12/2026); sem botão de fechar, a pedido do dono.
 * "Duelar" abre a procura só de pessoas (`?pessoas=1`): sem ninguém, a partida fica aberta e o
 * computador só joga se o jogador pedir.
 */
export function DuelHomeBanner() {
  const navigate = useNavigate();
  const { ref, fits } = useBannerFits(true);
  useEffect(() => {
    if (fits) track("duel_home_shown");
  }, [fits]);
  return (
    <section
      ref={ref}
      className={`home-video-card home-tema-card home-duel-card${fits ? "" : " measuring"}`}
      aria-label={T.duelHomeTitle}
      aria-hidden={fits ? undefined : true}
    >
      <span className="home-card-text">
        <b className="home-tema-tag">{T.duelHomeTag}</b>
        <strong>{T.duelHomeTitle}</strong>
        <small>{T.duelHomeSub}</small>
      </span>
      <button
        type="button"
        className="home-tema-cta"
        disabled={!fits}
        onClick={() => {
          track("duel_home_click");
          navigate("/online/procurar?pessoas=1");
        }}
      >
        {T.duelHomeCta}
      </button>
      <img
        className="home-tema-art home-duel-art"
        src="/art/duelo/home-banner.webp"
        alt=""
        aria-hidden="true"
        draggable={false}
      />
    </section>
  );
}
