/**
 * Figurinha do álbum: número fixo, a palavra, moldura e faixa na cor da raridade, estrela nas Épicas
 * e Lendárias. Quando há um ícone revisado (OpenMoji, stickerIcons.ts) ele aparece acima da palavra;
 * as outras são só tipográficas. O espaço vazio mostra só o número e as letras. Estilos em
 * app/styles/book-album.css.
 */
import type { ReactNode } from "react";
import { Star } from "lucide-react";
import { RARITY_CLASS } from "./bookIcons";
import { bookT as t } from "../../i18n/book";
import { lang } from "../../i18n";
import { stickerIcon } from "./stickerIcons";

const pad = (n: number) => String(n).padStart(3, "0");

export function StickerFace({
  word,
  n,
  rarity,
  isNew,
}: {
  word: string;
  n: number;
  rarity: number;
  isNew?: boolean;
}) {
  const icon = stickerIcon(lang(), word);
  return (
    <>
      <span className="album-sticker-top" aria-hidden="true">
        <span className="album-no">#{pad(n)}</span>
        {isNew && <span className="album-new">{t.newBadge}</span>}
      </span>
      {icon && <StickerIcon src={icon} className="album-icon" />}
      <span className="album-word" aria-hidden="true">
        {word}
      </span>
      <span className="album-band" aria-hidden="true">
        {rarity >= 3 && (
          <Star size={11} strokeWidth={3} fill="currentColor" aria-hidden />
        )}
        {t.rarities[rarity]}
      </span>
    </>
  );
}

/** Desenho da figurinha: decorativo (a palavra já está no rótulo); some sozinho se não carregar. */
export function StickerIcon({
  src,
  className,
}: {
  src: string;
  className: string;
}) {
  return (
    <img
      className={className}
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}

/** Figurinha colada: botão que abre a folha da palavra. */
export function AlbumSticker({
  word,
  n,
  rarity,
  isNew,
  focus,
  onOpen,
}: {
  word: string;
  n: number;
  rarity: number;
  isNew?: boolean;
  /** Veio de um toque numa figurinha nova (resultado ou lista): pisca para achar na página. */
  focus?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className={`album-sticker ${RARITY_CLASS[rarity] ?? "common"}${stickerIcon(lang(), word) ? " has-icon" : ""}${isNew ? " is-new" : ""}${focus ? " is-focus" : ""}`}
      aria-label={t.sticker(n, word, t.rarities[rarity] ?? "", !!isNew)}
      onClick={onOpen}
    >
      <StickerFace word={word} n={n} rarity={rarity} isNew={isNew} />
    </button>
  );
}

/** Espaço vazio: número e quantas letras (sem a pista). */
export function AlbumSlot({ n, letters }: { n: number; letters: number }) {
  return (
    <span
      className="album-slot"
      role="img"
      aria-label={t.emptySlot(n, letters)}
    >
      <span className="album-slot-no" aria-hidden="true">
        {pad(n)}
      </span>
      <span className="album-slot-blanks" aria-hidden="true">
        {"_".repeat(Math.min(letters, 9)).split("").join(" ")}
      </span>
      <span className="album-slot-len" aria-hidden="true">
        {t.letters(letters)}
      </span>
    </span>
  );
}

/** Figurinha pequena (resultado da partida e lista de novas): leva à página dela no álbum. */
export function MiniSticker({
  word,
  rarity,
  place,
  index = 0,
  children,
}: {
  word: string;
  rarity: number;
  /** "Animais · pág. 2" */
  place?: string;
  /** Ordem na fileira: atrasa um pouco a entrada de cada uma. */
  index?: number;
  children?: ReactNode;
}) {
  const icon = stickerIcon(lang(), word);
  return (
    <span
      className={`album-mini ${RARITY_CLASS[rarity] ?? "common"}`}
      style={{ animationDelay: `${Math.min(index, 5) * 70}ms` }}
    >
      <span className="album-mini-word">
        {icon && <StickerIcon src={icon} className="album-mini-icon" />}
        {word}
      </span>
      {place && <span className="album-mini-place">{place}</span>}
      {children}
    </span>
  );
}
