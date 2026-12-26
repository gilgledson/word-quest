import { useEffect } from "react";
import { PrivacyNotice } from "../components/PrivacyNotice";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { levels, maps } from "../data/catalog";
import { logoSrc } from "../i18n";
import { homeT as t, shellT } from "../i18n/screens";
import type { Player } from "../services/repository";
import { autostartEnabled } from "../services/featureFlags";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { worldArt } from "./WorldCard";

/**
 * Jogador que ainda não venceu nada: nenhuma fase com estrela (em qualquer idioma) e nenhuma vitória
 * no histórico (duelo online ou Casual). Perder a primeira fase não tira a tela simplificada.
 */
/** Fases vencidas até o duelo online virar o botão principal da tela inicial (antes, a Aventura). */
export const ONLINE_PRIMARY_WINS = 3;

export const newcomer = (p: Pick<Player, "stars" | "history">) =>
  !Object.values(p.stars ?? {}).some((n) => n > 0) &&
  !(p.history ?? []).some((g) => g.result === "win");

/** O início direto acontece uma vez por abertura do app: voltar da partida mostra esta tela. */
let autostartUsed = false;
/** Só para os testes: simula uma nova abertura do app. */
export const resetAutostart = () => {
  autostartUsed = false;
};

/**
 * Quem nunca começou partida nenhuma (nem fase, nem duelo, nem Casual) abre o app direto na fase 1,
 * sem passar por esta tela: desde 15/12/2026, 20–25% dos novos viam a tela e saíam sem tocar em
 * "Jogar". Uma vez por abertura e só com `flags.autostart` ligado (services/featureFlags).
 */
export const autostartPending = (
  p: Pick<Player, "stars" | "history" | "sessions">,
) =>
  !autostartUsed &&
  newcomer(p) &&
  Object.keys(p.sessions ?? {}).length === 0 &&
  (p.history ?? []).length === 0 &&
  autostartEnabled();

/**
 * Tela inicial de quem ainda não venceu nada (`newcomer`): só a arte do primeiro
 * mundo, o nome dele, uma frase e um botão. No funil de 12/2026, 36% de quem abria o jogo não
 * começava partida; a tela completa (duelo, liga, vídeo, loja, abas) dava escolhas demais a quem
 * ainda não sabe jogar. Cobre o topo e a barra de baixo; some depois da primeira vitória.
 */
export function FirstHome() {
  const sessions = usePlayer((s) => s.player.sessions);
  const auto = usePlayer((s) => autostartPending(s.player));
  const navigate = useNavigate();
  const world = maps[0];
  const level = levels[0];
  useEffect(() => {
    if (level && autostartPending(usePlayer.getState().player)) {
      autostartUsed = true;
      // Mesmo funil de antes, marcado como automático: "viu" e "tocou" contam juntos.
      track("first_autostart");
      navigate(`/play/${level.id}`, { replace: true });
      return;
    }
    track("first_home_shown");
  }, [level, navigate]);
  // Nada aparece antes de ir para a partida (a abertura do app ainda cobre a tela).
  if (auto && level) return null;
  if (!world || !level) return null;
  const art = worldArt(world);
  // Partida da primeira fase já começada (há letras confirmadas) e ainda sem resultado.
  const started = Object.entries(sessions).some(
    ([key, s]) =>
      key.startsWith(`vs:${level.id}:`) && !s.claimed && s.locked?.length > 0,
  );
  return createPortal(
    <section className="first-home" aria-labelledby="first-home-title">
      <img className="first-home-art" src={art.src} alt="" decoding="async" />
      <div className="first-home-brand">
        <span className="game-art art-book" aria-hidden="true" />
        <img src={logoSrc()} alt={shellT.logoAlt} width="420" height="140" />
      </div>
      <div className="first-home-body">
        <h1 id="first-home-title">{world.nome}</h1>
        <p>{t.firstHomeText}</p>
        <Link
          className="button first-home-cta"
          to={`/play/${level.id}`}
          onClick={() => track("first_home_play", { resumed: started })}
        >
          {started ? t.resumeMatch : t.playFirst}
          <ArrowRight size={28} aria-hidden="true" />
        </Link>
      </div>
      {/* Portal CrazyGames: esta tela cobre o app (e a faixa do aviso); o aviso vem aqui. */}
      <PrivacyNotice visible />
    </section>,
    document.body,
  );
}
