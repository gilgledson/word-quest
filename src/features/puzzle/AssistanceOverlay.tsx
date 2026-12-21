import { memo, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { Pointer } from "lucide-react";
import { stageRect } from "../../web/stage";

type Point = { x: number; y: number };
const center = (el: Element | null): Point | undefined => {
  if (!el) return undefined;
  const r = stageRect(el);
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/**
 * Camada da assistência automática (etapa 4): a mão leva a peça sugerida do banco até a casa onde
 * ela encaixa, mostrando o gesto de arrastar (só mostra; a letra não é colocada). Fica num portal
 * sobre a tela, com `pointer-events` desligado: não bloqueia toques nem desloca nada, e o jogador
 * pode arrastar por baixo. Sai da tela assim que a sugestão deixa de valer (quem chama desmonta).
 */
// memo: a página redesenha a cada passo do relógio da ajuda; a mão só muda com a peça e a casa (sem
// isso a animação recomeçava a cada desenho e a mão não saía do lugar).
export const AssistanceOverlay = memo(function AssistanceOverlay({
  tile,
  cell,
  animated,
}: {
  tile: string;
  cell: string;
  animated: boolean;
}) {
  const [path, setPath] = useState<{ from: Point; to: Point }>();
  useEffect(() => {
    const measure = () => {
      const from = center(document.querySelector(`[data-tile="${tile}"]`));
      const to = center(document.querySelector(`[data-cell="${cell}"]`));
      setPath(from && to ? { from, to } : undefined);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [tile, cell]);
  const motionProps = useMemo(() => {
    if (!path) return undefined;
    const { from, to } = path;
    return {
      initial: { x: from.x, y: from.y, opacity: 0 },
      animate: animated
        ? {
            x: [from.x, from.x, to.x, to.x],
            y: [from.y, from.y, to.y, to.y],
            opacity: [0, 1, 1, 0],
            scale: [1, 0.85, 0.85, 1],
          }
        : { x: from.x, y: from.y, opacity: 1 },
      transition: animated
        ? {
            duration: 1.8,
            times: [0, 0.2, 0.75, 1],
            repeat: Infinity,
            repeatDelay: 0.6,
            ease: "easeInOut" as const,
          }
        : { duration: 0 },
    };
  }, [path, animated]);
  if (!motionProps) return null;
  return createPortal(
    <motion.span
      className="stuck-drag-hand"
      aria-hidden="true"
      style={{ left: 0, top: 0 }}
      {...motionProps}
    >
      <Pointer size={40} strokeWidth={2.2} fill="#fff" />
    </motion.span>,
    document.body,
  );
});
