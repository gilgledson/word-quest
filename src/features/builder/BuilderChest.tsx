import { useState } from "react";
import { ChestReward } from "../../components/ChestReward";
import { builderChestsEarned } from "../../game/builder/adventure";
import { BUILDER_REWARDS } from "../../game/builder/config";
import { coinSource } from "../../services/coinFlow";
import { playSfx } from "../../services/sound";
import { buzz } from "../../services/haptics";
import { usePlayer } from "../../stores/player";
import { homeT as t } from "../../i18n/screens";

/** Baú da trilha do Construtor: um a cada 5 fases vencidas (contagem própria, separada das cruzadas). */
export function BuilderChest() {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const [prize, setPrize] = useState<number | null>(null);
  const ready = Math.max(
    0,
    builderChestsEarned(player.builderStars) -
      (player.builderChestsOpened ?? 0),
  );
  const open = () => {
    if (!ready) return;
    coinSource("bau");
    update((p) =>
      // confere de novo dentro da atualização: dois toques seguidos não pagam duas vezes
      builderChestsEarned(p.builderStars) > (p.builderChestsOpened ?? 0)
        ? {
            ...p,
            coins: p.coins + BUILDER_REWARDS.chestCoins,
            builderChestsOpened: (p.builderChestsOpened ?? 0) + 1,
          }
        : p,
    );
    playSfx(player.sound, "win");
    buzz(player.vibration, "win");
    setPrize(BUILDER_REWARDS.chestCoins);
  };
  return (
    <>
      <button
        type="button"
        className={`journey-chest game-art art-chest ${ready ? "ready" : ""}`}
        disabled={!ready}
        onClick={open}
        aria-label={
          ready ? t.openChest(BUILDER_REWARDS.chestCoins) : t.chestClosed
        }
      >
        {ready > 1 && <b className="chest-count">{ready}</b>}
      </button>
      {prize !== null && (
        <div
          className="swap-backdrop chest-backdrop"
          onClick={() => setPrize(null)}
        >
          <div
            className="swap-dialog chest-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={t.chestOpened}
            onClick={(e) => e.stopPropagation()}
          >
            <ChestReward coins={prize} animated={player.animations} />
            <button
              type="button"
              className="button primary"
              autoFocus
              onClick={() => setPrize(null)}
            >
              {t.continue}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
