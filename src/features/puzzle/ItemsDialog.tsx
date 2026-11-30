import { motion } from "motion/react";
import { Link } from "react-router-dom";
import { ChevronRight, Lock, X } from "lucide-react";
import {
  SHOP_ITEMS,
  VOWELS,
  type ItemId,
  type ShopItem,
} from "../../game/shop";
import { CoinIcon } from "../../components/CoinIcon";
import { MT } from "../../i18n/match";

interface Props {
  /** Usos de cada item no inventário. */
  counts: Record<ItemId, number>;
  /** Vogais que podem vir agora (a grade ainda precisa e há na reserva). */
  vowels: string[];
  /** O curinga cabe agora (há como abrir espaço no banco). */
  canJoker: boolean;
  /** A Mão nova consegue trocar alguma peça agora (há letras novas na reserva). */
  canNewHand: boolean;
  onNewHand: () => void;
  animated: boolean;
  /** Saldo do jogador: a compra rápida acontece aqui mesmo, sem sair da partida. */
  coins: number;
  onBuy: (id: ItemId) => void;
  /** Mostra o atalho para a Loja (fora do duelo ao vivo, onde sair da tela tem custo). */
  shopLink?: boolean;
  onJoker: () => void;
  onVowel: (letter: string) => void;
  onCancel: () => void;
}

/** Preço e botão verde "Comprar": o pacote entra no inventário e já pode ser usado na folha. */
function BuyBox({
  item,
  coins,
  onBuy,
}: {
  item: ShopItem;
  coins: number;
  onBuy: (id: ItemId) => void;
}) {
  return (
    <div className="items-buy-box">
      <span className="items-price">
        <CoinIcon size={16} /> {MT.coinsN(item.preco)}
      </span>
      <button
        type="button"
        className="items-buy"
        aria-label={MT.buyFor(item.nome, item.preco)}
        disabled={coins < item.preco}
        onClick={() => onBuy(item.id)}
      >
        {MT.buy}
      </button>
    </div>
  );
}

/**
 * "Compra rápida": folha que sobe de baixo na vez do jogador, com a grade e o banco ainda à vista.
 * Compra curinga, kit de vogais e Mão nova com moedas e usa na hora (só as vogais que a grade precisa ficam azuis).
 */
export function ItemsDialog({
  counts,
  vowels,
  canJoker,
  canNewHand,
  onNewHand,
  animated,
  coins,
  onBuy,
  shopLink = true,
  onJoker,
  onVowel,
  onCancel,
}: Props) {
  const [joker, kit, hand] = SHOP_ITEMS;
  return (
    <motion.div
      className="items-backdrop"
      initial={animated ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      onClick={(e) => e.target === e.currentTarget && onCancel()}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <motion.div
        className="items-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={MT.quickShop}
        initial={animated ? { y: "100%" } : false}
        animate={{ y: 0 }}
        transition={{ type: "spring", damping: 26, stiffness: 320 }}
      >
        <span className="items-handle" aria-hidden="true" />
        <div className="items-head">
          <h2>
            <img src="/art/loja/mochila.webp" alt="" aria-hidden="true" />
            {MT.quickShop}
          </h2>
          <button type="button" aria-label={MT.close} onClick={onCancel}>
            <X />
          </button>
        </div>
        <p className="items-balance">
          <span>
            {MT.balance} <CoinIcon size={18} /> <b>{coins}</b>
          </span>
        </p>
        <section className="items-row" aria-label={joker.nome}>
          <img src="/art/loja/curinga.webp" alt="" aria-hidden="true" />
          <div className="items-info">
            <h3>{joker.nome}</h3>
            <p>{joker.resumo}</p>
            <span className="items-owned">
              {MT.youHave} <b>{counts.curinga}</b>
            </span>
          </div>
          <BuyBox item={joker} coins={coins} onBuy={onBuy} />
          {counts.curinga > 0 && (
            <button
              type="button"
              className="button primary items-use"
              aria-label={MT.useJoker}
              disabled={!canJoker}
              onClick={onJoker}
            >
              {MT.useJoker}
            </button>
          )}
        </section>
        <section className="items-row vowels" aria-label={kit.nome}>
          <img src="/art/loja/vogais.webp" alt="" aria-hidden="true" />
          <div className="items-info">
            <h3>{kit.nome}</h3>
            <p>{kit.resumo}</p>
            <span className="items-owned">
              {MT.youHave} <b>{counts.vogal}</b>
            </span>
          </div>
          <BuyBox item={kit} coins={coins} onBuy={onBuy} />
          {counts.vogal > 0 && (
            <>
              <div className="items-vowels">
                {VOWELS.map((v) => {
                  const ok = vowels.includes(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      className={ok ? "" : "locked"}
                      aria-label={MT.takeVowel(v)}
                      disabled={!ok}
                      onClick={() => onVowel(v)}
                    >
                      {v}
                      {!ok && <Lock aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              <small className="items-legend">
                {vowels.length ? MT.vowelLegend : MT.noVowelsNeeded}
              </small>
            </>
          )}
        </section>
        <section className="items-row" aria-label={hand.nome}>
          <img src="/art/loja/mao-nova.webp" alt="" aria-hidden="true" />
          <div className="items-info">
            <h3>{hand.nome}</h3>
            <p>{hand.resumo}</p>
            <span className="items-owned">
              {MT.youHave} <b>{counts.maonova}</b>
            </span>
          </div>
          <BuyBox item={hand} coins={coins} onBuy={onBuy} />
          {counts.maonova > 0 && (
            <button
              type="button"
              className="button primary items-use"
              aria-label={MT.useNewHand}
              disabled={!canNewHand}
              onClick={onNewHand}
            >
              {MT.useNewHand}
            </button>
          )}
        </section>
        {shopLink && (
          <Link className="items-shop" to="/loja">
            {MT.goShop}
            <ChevronRight aria-hidden="true" />
          </Link>
        )}
      </motion.div>
    </motion.div>
  );
}
