import { useState } from "react";
import { createPortal } from "react-dom";
import { CoinIcon } from "../components/CoinIcon";
import { FramedAvatar } from "../components/FrameArt";
import { avatarOf } from "../game/avatars";
import { wearBoard, type BoardId } from "../game/boards";
import { wearFrame, type FrameId } from "../game/frames";
import {
  LUCKY_CHEST,
  luckyPool,
  openLuckyChest,
  type LuckyPrize,
} from "../game/luckyChest";
import { coinSource } from "../services/coinFlow";
import { buzz } from "../services/haptics";
import { playSfx } from "../services/sound";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { framesT, luckyT as t } from "../i18n/screens";
import { BoardSwatch } from "./ShopFrames";

/** Nome do prêmio no idioma em uso. */
export function prizeName(prize: LuckyPrize) {
  return prize.kind === "avatar"
    ? avatarOf(prize.item).name
    : prize.kind === "frame"
      ? framesT.names[prize.item as FrameId]
      : framesT.boardNames[prize.item as BoardId];
}

/** Arte do prêmio: o avatar, o avatar do jogador com a moldura ou a mini grade com o tema. */
function PrizeArt({ prize }: { prize: LuckyPrize }) {
  const face = usePlayer((s) => s.player.avatar);
  if (prize.kind === "avatar")
    return <FramedAvatar opponent={avatarOf(prize.item)} size={96} />;
  if (prize.kind === "frame")
    return (
      <FramedAvatar
        opponent={avatarOf(face)}
        size={80}
        frame={prize.item as FrameId}
      />
    );
  return <BoardSwatch board={prize.item as BoardId} size="big" />;
}

/**
 * Baú da sorte na aba Itens da loja (game/luckyChest): por 150 moedas sai um cosmético que o
 * jogador ainda não tem, mostrado numa janela com "Usar agora".
 */
export function LuckyChest({ onNote }: { onNote: (text: string) => void }) {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const [prize, setPrize] = useState<LuckyPrize | null>(null);
  const left = luckyPool(player).length;
  const open = () => {
    const rand = Math.random();
    const { prize: won } = openLuckyChest(player, rand);
    if (!won) return;
    coinSource("bau_sorte");
    // Sorteia de novo dentro da atualização com o mesmo número: dois toques não pagam duas vezes.
    update((p) => openLuckyChest(p, rand).player);
    playSfx(player.sound, "win");
    buzz(player.vibration, "win");
    track("lucky_chest_opened", {
      price: LUCKY_CHEST.price,
      kind: won.kind,
      item: won.item,
      left: left - 1,
    });
    setPrize(won);
  };
  const close = () => setPrize(null);
  const use = () => {
    if (!prize) return;
    update((p) =>
      prize.kind === "avatar"
        ? { ...p, avatar: prize.item }
        : prize.kind === "frame"
          ? wearFrame(p, prize.item as FrameId)
          : wearBoard(p, prize.item as BoardId),
    );
    onNote(t.using(prizeName(prize)));
    setPrize(null);
  };
  return (
    <>
      <li className="shop-item shop-lucky">
        <span className="shop-art lucky" aria-hidden="true">
          <span className="game-art art-chest" />
        </span>
        <div className="shop-item-text">
          <h2>{t.name}</h2>
          <p>{left ? t.text : t.allOwned}</p>
          {left > 0 && <span className="shop-badge">{t.left(left)}</span>}
        </div>
        {left > 0 && (
          <button
            type="button"
            className="button primary shop-buy"
            disabled={player.coins < LUCKY_CHEST.price}
            aria-label={t.openLabel(LUCKY_CHEST.price)}
            onClick={open}
          >
            {t.open}
            <span>
              <CoinIcon size={20} /> {LUCKY_CHEST.price}
            </span>
          </button>
        )}
      </li>
      {prize &&
        createPortal(
          <div
            className="swap-backdrop chest-backdrop"
            onClick={close}
            onKeyDown={(e) => e.key === "Escape" && close()}
          >
            <div
              className={`swap-dialog chest-dialog lucky-dialog ${player.animations ? "animated" : ""}`}
              role="dialog"
              aria-modal="true"
              aria-label={t.title}
              onClick={(e) => e.stopPropagation()}
            >
              <h2>{t.title}</h2>
              <div className="lucky-prize">
                <PrizeArt prize={prize} />
              </div>
              <p className="lucky-kind">{t.kind[prize.kind]}</p>
              <p className="lucky-name">{prizeName(prize)}</p>
              <div className="lucky-actions">
                <button
                  type="button"
                  className="button primary"
                  autoFocus
                  onClick={use}
                >
                  {t.use}
                </button>
                <button type="button" className="button" onClick={close}>
                  {t.keep}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
