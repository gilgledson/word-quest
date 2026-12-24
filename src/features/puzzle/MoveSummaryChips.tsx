import { Check, Timer, X } from "lucide-react";
import { confirmChips, summaryText, type MoveSummary } from "./messages";

/**
 * Resumo da jogada em etiquetas coloridas no painel da pista: ✓ verde para os pontos, ✕ vermelho
 * para as letras erradas e o desconto, relógio cinza-azulado para o tempo esgotado. O lembrete que
 * acompanha o resumo fica numa linha embaixo: o painel nunca passa de duas linhas. O leitor de tela
 * lê a frase completa.
 */
export function MoveSummaryChips({ summary }: { summary: MoveSummary }) {
  const chips = confirmChips(summary.move, summary.timeUp);
  // Três etiquetas não cabem numa linha no celular: a do relógio fica só com o ícone.
  const tight = chips.length > 2;
  return (
    <>
      <span className="sr-only">{summaryText(summary)}</span>
      <span className="msg-chips" aria-hidden="true">
        {chips.map((c) => (
          <span key={c.tone} className={`msg-chip ${c.tone}`}>
            {c.tone === "good" ? (
              <Check size={15} strokeWidth={3.5} />
            ) : c.tone === "bad" ? (
              <X size={15} strokeWidth={3.5} />
            ) : (
              <Timer size={15} strokeWidth={3} />
            )}
            {!(tight && c.tone === "info") && c.text}
          </span>
        ))}
      </span>
      {summary.note && (
        <span className="msg-note" aria-hidden="true">
          {summary.note}
        </span>
      )}
    </>
  );
}
