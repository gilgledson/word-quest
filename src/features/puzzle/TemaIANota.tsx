import { Star } from "lucide-react";
import { useEffect, useState } from "react";
import type { TemaIA } from "../../game/temaIA";
import { temaIAT as t } from "../../i18n/temaIA";
import { track } from "../../services/telemetry";
import { avaliarTema, notaDoTema, useTemasIA } from "../../services/temaIA";

/**
 * Fim da partida num tabuleiro do Crie seu tema: pede uma nota de 1 a 5 estrelas, uma vez por
 * tema. Depois do toque, agradece no mesmo lugar.
 */
export function TemaIANota({
  tema,
  puzzleId,
}: {
  tema: TemaIA;
  puzzleId?: string;
}) {
  // Decide ao abrir: quem já deu nota a este tema não vê de novo (e o agradecimento não some).
  const [pedir] = useState(
    () => notaDoTema(useTemasIA.getState(), tema.id) === undefined,
  );
  const [nota, setNota] = useState(0);
  // Estrela sob o dedo/mouse: acende até ela, para o jogador ver a nota antes de soltar.
  const [hover, setHover] = useState(0);
  useEffect(() => {
    if (pedir) track("tema_ia_rate_shown");
  }, [pedir]);
  if (!pedir) return null;
  const acesa = nota || hover;
  return (
    <div className="tema-ia-rate" role="group" aria-label={t.rateAsk}>
      <p className="tema-ia-rate-ask">{t.rateAsk}</p>
      <div className="tema-ia-rate-stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className={`tema-ia-rate-star${n <= acesa ? " on" : ""}`}
            aria-label={t.rateStar(n)}
            aria-pressed={nota ? n === nota : undefined}
            disabled={!!nota}
            onPointerEnter={() => setHover(n)}
            onPointerLeave={() => setHover(0)}
            onClick={() => {
              setNota(n);
              void avaliarTema(tema, n, puzzleId);
            }}
          >
            <Star size={30} strokeWidth={2.2} aria-hidden="true" />
          </button>
        ))}
      </div>
      {nota > 0 && (
        <p className="tema-ia-rate-thanks" role="status">
          {t.rateThanks}
        </p>
      )}
    </div>
  );
}
