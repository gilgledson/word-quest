import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { levels, maps } from "../data/catalog";
import { logoSrc } from "../i18n";
import { homeT as t, shellT } from "../i18n/screens";
import type { Player } from "../services/repository";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { worldArt } from "./WorldCard";

/**
 * Jogador que ainda não venceu nada: nenhuma fase com estrela (em qualquer idioma) e nenhuma vitória
 * no histórico (duelo online ou Casual). Perder a primeira fase não tira a tela simplificada.
 */
export const newcomer = (p: Pick<Player, "stars" | "history">) =>
  !Object.values(p.stars ?? {}).some((n) => n > 0) &&
  !(p.history ?? []).some((g) => g.result === "win");

/**
 * Tela inicial de quem ainda não venceu nada (`newcomer`): só a arte do primeiro
 * mundo, o nome dele, uma frase e um botão. No funil de 12/2026, 36% de quem abria o jogo não
 * começava partida; a tela completa (duelo, liga, vídeo, loja, abas) dava escolhas demais a quem
 * ainda não sabe jogar. Cobre o topo e a barra de baixo; some depois da primeira vitória.
 */
export function FirstHome() {
  const sessions = usePlayer((s) => s.player.sessions);
  const world = maps[0];
  const level = levels[0];
  useEffect(() => track("first_home_shown"), []);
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
    </section>,
    document.body,
  );
}
