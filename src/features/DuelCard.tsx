import { useState } from "react";
import { Link } from "react-router-dom";
import { builderEnabled } from "../services/featureFlags";
import { ModeSheet } from "./builder/ModePicker";
import { usePlayer } from "../stores/player";
import { Play, UserPlus } from "lucide-react";
import { track } from "../services/telemetry";
import { homeT as t } from "../i18n/screens";
import { onlineText as onlineT } from "../i18n/online";
import { useMatchItems } from "./myMatches";
import { RivalsStrip } from "./Rivals";
import { SentChallengesStrip } from "./SentChallenges";

/**
 * Card "Duelo online" no topo da tela inicial: é a função que o jogo quer popularizar, então fica em
 * destaque. Um banner fixo (o explorador e a Latina frente a frente com o escudo VS, sem o avatar do jogador), o botão grande
 * "Jogar agora" (abre direto a busca de oponente, que chama a IA se ninguém aparecer) e "Convidar
 * amigo" (o lobby, onde se cria a sala e se manda o código). Com duelo por turnos esperando a jogada
 * dele, o botão vira "Jogar (N)" e leva à lista de partidas. Com desafio enviado esperando resposta,
 * aparece a faixa "Desafios enviados (N)", que abre a lista num bottom sheet. Sem `primary` (quem
 * ainda não venceu a fase 1), o "Jogar agora" fica discreto: o principal é o da Aventura.
 */
export function DuelCard({ primary = true }: { primary?: boolean }) {
  const myTurns = useMatchItems().filter((m) => m.state === "yourTurn").length;
  // Com o Construtor ligado, "Jogar agora" pergunta a modalidade (bottom sheet).
  const [picking, setPicking] = useState(false);
  const animated = usePlayer((s) => s.player.animations);
  return (
    <section className="duel-card" aria-label={t.duelTitle}>
      <span className="duel-card-faces" aria-hidden="true">
        <img
          className="duel-face me"
          src="/art/opponents/jogador-happy.webp"
          alt=""
          draggable={false}
        />
        <img
          className="duel-vs"
          src="/art/duelo/vs.webp"
          alt=""
          draggable={false}
        />
        <img
          className="duel-face friend"
          src="/art/opponents/latina-happy.webp"
          alt=""
          draggable={false}
        />
      </span>
      <span className="duel-card-text">
        <span className="duel-card-title">
          <strong>{t.duelTitle}</strong>
          <span className="duel-card-badge">{t.duelBadge}</span>
        </span>
        {myTurns ? (
          <small className="duel-card-turn">
            {onlineT.yourTurnCount(myTurns)}
          </small>
        ) : (
          <small>{t.duelSub}</small>
        )}
      </span>
      <span className="duel-card-actions">
        <Link
          className={`duel-card-cta${primary ? "" : " secondary"}`}
          to={myTurns ? "/online" : "/online/procurar"}
          aria-label={
            myTurns
              ? `${t.duelTitle}: ${onlineT.yourTurnCount(myTurns)}`
              : t.duelPlayLabel
          }
          onClick={(e) => {
            track("home_duel_card", { action: myTurns ? "turns" : "play" });
            if (!myTurns && builderEnabled()) {
              e.preventDefault();
              setPicking(true);
            }
          }}
        >
          <Play size={20} fill="currentColor" aria-hidden="true" />{" "}
          {myTurns ? `${onlineT.play} (${myTurns})` : t.duelPlay}
        </Link>
        <Link
          className="duel-card-invite"
          to="/online"
          aria-label={t.duelInvite}
          onClick={() => track("home_duel_card", { action: "invite" })}
        >
          <UserPlus size={18} aria-hidden="true" />
          {/* Em telas estreitas fica só o ícone (o nome segue no aria-label). */}
          <span className="duel-card-invite-text">{t.duelInvite}</span>
        </Link>
      </span>
      {/* Desafios que o jogador mandou e ainda esperam resposta (abre a lista com "Cancelar"). */}
      <SentChallengesStrip />
      {picking && (
        <ModeSheet onClose={() => setPicking(false)} animated={animated} />
      )}
      {/* Quem já duelou com ele: desafiar de novo ou pedir amizade (busca pelo nome). */}
      <RivalsStrip />
    </section>
  );
}
