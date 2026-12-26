/**
 * Bottom sheet (Motion): sobe de baixo, fecha arrastando para baixo, tocando fora, no X ou com Esc.
 * Usado nos desafios enviados e nos pacotes de moedas da loja.
 */
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion, type PanInfo } from "motion/react";
import { X } from "lucide-react";
import { onlineText as T } from "../i18n/online";

export function BottomSheet({
  title,
  onClose,
  children,
  className,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Classe a mais no painel (para o estilo de cada uso). */
  className?: string;
  /** Fica preso no pé da folha, fora da parte que rola (ex.: o botão principal). */
  footer?: ReactNode;
}) {
  const still = useReducedMotion();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const dragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 600) onClose();
  };
  return createPortal(
    <motion.div
      className="sheet-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.section
        className={className ? `bottom-sheet ${className}` : "bottom-sheet"}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={still ? { opacity: 0 } : { y: "100%" }}
        animate={still ? { opacity: 1 } : { y: 0 }}
        exit={still ? { opacity: 0 } : { y: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        drag={still ? false : "y"}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={dragEnd}
      >
        <span className="bottom-sheet-handle" aria-hidden="true" />
        <header className="bottom-sheet-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="bottom-sheet-close"
            aria-label={T.closeSheet}
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="bottom-sheet-body">{children}</div>
        {footer}
      </motion.section>
    </motion.div>,
    document.body,
  );
}
