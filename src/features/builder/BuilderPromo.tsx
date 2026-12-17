/**
 * Convite discreto para o Construtor de Palavras (referências: docs/referencias/construtor-lancamento/):
 * uma faixa baixa no formato do card da Liga, com as pecinhas, o título com o selo NOVO, uma linha
 * de texto e o botão. Na home ("Testar") até o jogador terminar a 1ª partida do modo; no Casual
 * ("Abrir") sempre, com o selo só até a 1ª partida.
 */
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { BT } from "../../i18n/builder";
import { builderEnabled } from "../../services/featureFlags";
import { track } from "../../services/telemetry";
import { usePlayer } from "../../stores/player";

/** Três peças bege (A, B, C) com folhinhas, no traço das peças do jogo. */
export function BuilderTilesIcon({ size = 48 }: { size?: number }) {
  const tile = (x: number, y: number, rot: number, letter: string) => (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect
        x="-11"
        y="-11"
        width="22"
        height="22"
        rx="5"
        fill="#ffe2a2"
        stroke="#b9853d"
        strokeWidth="1.6"
      />
      <rect x="-11" y="6" width="22" height="5" rx="2.5" fill="#e7b964" />
      <text
        y="5"
        textAnchor="middle"
        fontSize="15"
        fontWeight="900"
        fill="#5b3a10"
        fontFamily="Nunito, sans-serif"
      >
        {letter}
      </text>
    </g>
  );
  return (
    <svg
      className="builder-promo-icon"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <circle cx="32" cy="34" r="27" fill="#d9ecff" />
      <path d="M8 46c4-10 12-12 16-10-5 4-9 8-16 10z" fill="#7cc46a" />
      <path d="M56 44c-3-9-11-12-15-10 5 3 8 7 15 10z" fill="#62b257" />
      {tile(32, 20, -6, "A")}
      {tile(20, 41, -10, "B")}
      {tile(44, 41, 8, "C")}
    </svg>
  );
}

export function BuilderPromo({ place }: { place: "home" | "casual" }) {
  const played = usePlayer((s) => s.player.builderStats?.played ?? 0);
  const fresh = played === 0;
  const visible = builderEnabled() && (place === "casual" || fresh);
  useEffect(() => {
    if (visible) track("builder_promo_shown", { place, fresh });
  }, [visible, place, fresh]);
  if (!visible) return null;
  return (
    <section
      className={`league-card builder-promo ${place}`}
      aria-label={BT.mode}
    >
      <div className="league-card-head">
        <span className="builder-promo-art">
          <BuilderTilesIcon />
          {fresh && <em className="builder-new-tag sticker">{BT.newTag}</em>}
        </span>
        <span className="league-card-text">
          <strong>{BT.mode}</strong>
          <small>{place === "home" ? BT.promoHome : BT.promoCasual}</small>
        </span>
        <Link
          className="builder-promo-cta"
          to="/construtor"
          onClick={() => track("builder_promo_tap", { place, fresh })}
        >
          {place === "home" ? BT.promoTry : BT.promoOpen}
        </Link>
      </div>
    </section>
  );
}
