import { Check, Lightbulb, Shuffle, SkipForward } from "lucide-react";
import type { ReactNode } from "react";
import { motion } from "motion/react";
import { economy, type Tile } from "../../game/crossword-engine";
import { useRackSlots } from "../../hooks/useRackSlots";
import type { useLetterDrag } from "../../hooks/useLetterDrag";
import { MT } from "../../i18n/match";

interface Props {
  rack: Tile[];
  letterDrag: ReturnType<typeof useLetterDrag>;
  /** É a vez do jogador. */
  mine: boolean;
  /** Preferência "Animações" do perfil (entrada das peças). */
  animated: boolean;
  /** Animações ligadas e sem "reduzir movimento" (toque, pulso do ✓). */
  fxEnabled: boolean;
  /** Letras colocadas na grade e ainda não confirmadas. */
  pendingCount: number;
  /** Peça em destaque no tutorial (a que serve na casa azul). */
  spotlight?: string;
  pulse: number;
  /** Já trocou letras nesta vez (só uma troca por vez). */
  swapped: boolean;
  /** Troca grátis (primeiras fases): o botão mostra "grátis" no lugar do preço. */
  swapFree?: boolean;
  hinting: boolean;
  /** Peças em voo (da grade para o banco ou o contrário): ficam invisíveis até a letra chegar. */
  flying?: ReadonlySet<string>;
  onInsert: (tileId: string) => void;
  onSwap: () => void;
  onConfirm: () => void;
  onHint: () => void;
  /** Preço da próxima Dica; `null` quando as dicas da partida acabaram. */
  hintCost?: number | null;
  /** Saldo: com moedas a menos que o preço, o preço da Dica fica em vermelho. */
  coins?: number;
  /** Dicas ganhas em vídeo: o botão mostra quantas restam ("grátis ×5"). */
  videoHints?: number;
  /** Usos de itens da loja no inventário (contador no botão "Loja"). */
  itemsCount?: number;
  /** Mostra o botão redondo "Loja" ao lado do banco (fora do tutorial): compra e usa itens. */
  showItems?: boolean;
  onItems?: () => void;
  /** Botão do Grande Livro à esquerda do banco (partidas que contam para o livro). */
  book?: ReactNode;
  /** Tutorial: ✓ desligado até a palavra guiada ficar inteira. */
  confirmLocked?: boolean;
  /** Tutorial: Trocar e Dica desligados durante a jogada guiada. */
  toolsLocked?: boolean;
  /**
   * Assistência automática, etapa 5: a Dica grátis pulsa com a frase (a paga nunca pulsa; quem
   * chama só liga quando ela é grátis).
   */
  hintOffer?: boolean;
  /** Assistência automática: a peça sugerida (uma só). */
  assistTile?: string;
  /** "pulse" (etapa 2, de leve) ou "glow" (etapas 3 a 5, junto com a casa). */
  assistTileLevel?: "pulse" | "glow";
  /**
   * Botão de mensagens rápidas (duelo entre pessoas): fica à direita do banco, onde o polegar
   * alcança, e a Loja passa para a esquerda.
   */
  chat?: ReactNode;
}
/** Banco de letras e a barra de ações (trocar, confirmar/passar, dica). */
export function TurnControls({
  rack,
  letterDrag,
  mine,
  animated,
  fxEnabled,
  pendingCount,
  spotlight,
  pulse,
  hinting,
  swapped,
  swapFree = false,
  flying,
  onInsert,
  onSwap,
  onConfirm,
  onHint,
  hintCost = economy.hint[0],
  coins,
  videoHints = 0,
  itemsCount = 0,
  showItems = itemsCount > 0,
  onItems,
  confirmLocked = false,
  hintOffer = false,
  assistTile,
  assistTileLevel = "pulse",
  toolsLocked = false,
  chat,
  book,
}: Props) {
  const slots = useRackSlots(
    rack.map((t) => t.id),
    economy.rackMax,
  );
  const hasPending = pendingCount > 0;
  // A Dica só é empurrada quando sai de graça e o jogador pode usá-la agora.
  const nudging = hintOffer && hintCost === 0 && mine && !toolsLocked;
  // O botão diz quantas letras a confirmação vale, em vez de um número solto no canto.
  const confirmLabel = MT.confirmN(pendingCount);
  const byId = new Map(rack.map((t) => [t.id, t]));
  return (
    <>
      <div
        className={`bank-row ${showItems || chat || book ? "with-shop" : ""} ${chat ? "with-chat" : ""}`}
      >
        {chat}
        {!chat && book}
        <div className="letter-bank" role="group" aria-label={MT.rackLetters}>
          {slots.map((id, slot) => {
            const t = id ? byId.get(id) : undefined;
            if (!t)
              return (
                <button
                  type="button"
                  className="slot-empty"
                  disabled
                  tabIndex={-1}
                  aria-hidden="true"
                  data-slot={slot}
                  key={`slot-${slot}`}
                />
              );
            return (
              <motion.button
                {...letterDrag.bind(t.id, t.joker ? "★" : t.letter)}
                className={`${t.joker ? "joker" : ""} ${letterDrag.drag?.tileId === t.id ? "drag-source" : ""} ${flying?.has(t.id) ? "in-flight" : ""} ${spotlight === t.id ? "tutorial-pick" : ""} ${assistTile === t.id ? (assistTileLevel === "glow" ? "stuck-tile" : "assist-tile") : ""}`}
                draggable={false}
                disabled={!mine}
                initial={animated ? { scale: 0.6, opacity: 0 } : false}
                animate={{ scale: 1, opacity: 1 }}
                whileTap={fxEnabled ? { scale: 1.07, y: -4 } : undefined}
                key={t.id}
                data-tile={t.id}
                data-slot={slot}
                onClick={(event) => {
                  if (letterDrag.clickAllowed(event.detail === 0))
                    onInsert(t.id);
                }}
                aria-label={
                  t.joker ? MT.insertJoker : MT.insertLetter(t.letter)
                }
              >
                {t.joker ? "★" : t.letter}
              </motion.button>
            );
          })}
        </div>
        {showItems && (
          <motion.button
            type="button"
            disabled={!mine}
            onClick={onItems}
            whileTap={fxEnabled ? { scale: 0.92 } : undefined}
            aria-label={itemsCount > 0 ? MT.shopN(itemsCount) : MT.quickShop}
            className="quick-shop-button"
          >
            <img src="/art/loja/mochila.webp" alt="" draggable={false} />
            <span>{MT.shopShort}</span>
            {itemsCount > 0 && <b aria-hidden="true">{itemsCount}</b>}
          </motion.button>
        )}
      </div>
      <div className="puzzle-tools">
        <button
          disabled={!mine || !rack.length || swapped || toolsLocked}
          onClick={onSwap}
          aria-label={MT.swap}
        >
          <Shuffle />
          {MT.swap}{" "}
          <span>
            {swapped
              ? MT.onePerTurn
              : swapFree
                ? MT.free
                : `${economy.swap[0]} ◉`}
          </span>
        </button>
        <motion.button
          className={`confirm-button ${hasPending ? "" : "is-pass"}`}
          disabled={!mine || confirmLocked}
          onClick={onConfirm}
          whileTap={fxEnabled ? { scale: 0.94 } : undefined}
          aria-label={hasPending ? confirmLabel : MT.pass}
        >
          {hasPending ? <Check /> : <SkipForward />}
          <small data-testid="confirm-label">
            {hasPending ? confirmLabel : MT.pass}
          </small>
          {fxEnabled && pulse > 0 && (
            <span key={pulse} className="confirm-pulse" aria-hidden="true" />
          )}
        </motion.button>
        {nudging && (
          // Camada sobreposta: a frase não empurra nada na tela.
          <span className="stuck-tip" role="status">
            {MT.stuckFree}
          </span>
        )}
        <button
          className={`${hinting ? "fx-hint-btn" : ""} ${nudging ? "stuck-pulse" : ""}`}
          disabled={!mine || toolsLocked || hintCost === null}
          onClick={onHint}
          aria-label={MT.hintButton}
          title={hintCost === null ? MT.hintLimit : MT.hintLabel(hintCost)}
          data-hint-button=""
        >
          <Lightbulb />
          {MT.hintButton}{" "}
          {hintCost === 0 ? (
            <span className="plus-free">
              {MT.hintFree}
              {videoHints > 0 && ` ×${videoHints}`}
            </span>
          ) : (
            hintCost !== null && (
              <span
                className={
                  coins !== undefined && coins < hintCost ? "hint-short" : ""
                }
              >
                {hintCost} ◉
              </span>
            )
          )}
        </button>
      </div>
    </>
  );
}
