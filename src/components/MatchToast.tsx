import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";

/**
 * Onde os avisos curtos da partida flutuam: no topo da tela, por cima do cabeçalho, sem empurrar o
 * tabuleiro nem os botões. Dois avisos ao mesmo tempo (convite e aposta) ficam um embaixo do outro.
 */
export function MatchToasts({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="match-toasts">{children}</div>,
    document.body,
  );
}

/**
 * Aviso curto da partida (recompensa de convite, resultado da aposta), dentro de `MatchToasts`.
 * Some sozinho depois de `ms`; tocar fecha antes.
 */
export function MatchToast({
  tone = "win",
  children,
  ms = 5000,
}: {
  tone?: "win" | "lose" | "neutral";
  children: ReactNode;
  ms?: number;
}) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setOpen(false), ms);
    return () => window.clearTimeout(t);
  }, [ms]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={`match-toast ${tone}`}
          role="status"
          initial={{ opacity: 0, y: -16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
          onClick={() => setOpen(false)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
