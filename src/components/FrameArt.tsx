import type { CSSProperties } from "react";
import { FRAME_HOLE, frameArt, type FrameId } from "../game/frames";
import type { OpponentProfile } from "../game/opponents";
import { OpponentAvatar } from "./OpponentAvatar";

/**
 * A moldura de perfil por cima de um avatar redondo. Vai dentro do elemento do avatar (com a classe
 * `has-frame`, que tem `position: relative` e o tamanho do rosto): a arte é maior que ele, na
 * proporção do furo de cada moldura, e o furo, um pouco menor que o rosto, cobre a borda dele.
 */
export function FrameArt({ frame }: { frame: FrameId }) {
  const side = `${((100 / FRAME_HOLE[frame]) * 0.94).toFixed(1)}%`;
  return (
    <img
      className="frame-art"
      src={frameArt(frame)}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={{ width: side, height: side }}
    />
  );
}

/**
 * Selo "PLUS" no canto do rosto de quem assina o WordQuest Plus (arte do ChatGPT,
 * docs/referencias/plus-selo-chatgpt.png). Vai dentro do elemento do avatar, como a moldura.
 */
export function PlusStamp() {
  return (
    <img
      className="plus-stamp"
      src="/art/plus/selo.webp"
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

/**
 * Avatar redondo de `size` px com a moldura em uso (ou sem nenhuma) e, para quem assina o Plus, o
 * selo e um aro roxo com fio dourado (sem moldura comprada; com ela, vale a moldura).
 */
export function FramedAvatar({
  opponent,
  size,
  frame,
  plus,
  className = "",
}: {
  opponent: Pick<OpponentProfile, "id">;
  size: number;
  frame?: FrameId;
  /** Assinante do WordQuest Plus: mostra o selo no canto. */
  plus?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`framed-avatar ${frame ? "has-frame" : ""} ${plus ? "has-stamp" : ""} ${plus && !frame ? "plus-ring" : ""} ${className}`}
      style={
        {
          width: size,
          height: size,
          "--plus-ring": `${Math.max(2, Math.round(size * 0.06))}px`,
        } as CSSProperties
      }
    >
      <OpponentAvatar opponent={opponent} size={size} />
      {frame && <FrameArt frame={frame} />}
      {plus && <PlusStamp />}
    </span>
  );
}
