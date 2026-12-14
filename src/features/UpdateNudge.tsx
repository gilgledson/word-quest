import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Download } from "lucide-react";
import { CoinIcon } from "../components/CoinIcon";
import { today } from "../data/catalog";
import { rewardOf } from "../game/loginReward";
import {
  claimUpdateReward,
  isOldNative,
  noteNative,
  UPDATE_REWARD,
  updateRewardDue,
} from "../game/updateReward";
import { coinSource } from "../services/coinFlow";
import { buzz } from "../services/haptics";
import { nativeVersion } from "../services/nativeVersion";
import { STORE_ID } from "../services/review";
import { playSfx } from "../services/sound";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { updateT as t } from "../i18n/screens";

/** Versão da loja instalada (lida uma vez). */
function useNative() {
  const [native, setNative] = useState<string>();
  useEffect(() => {
    let alive = true;
    void nativeVersion().then((v) => alive && setNative(v));
    return () => {
      alive = false;
    };
  }, []);
  return native;
}

let shownThisSession = false;

/**
 * Na tela inicial, para quem está numa versão da loja anterior à 7.3: convite para atualizar na
 * Play Store com o prêmio em moedas. Anota a versão antiga no jogador (para dar o prêmio depois).
 * Medição: `update_nudge_shown` (1 vez por sessão) e `update_nudge_tap`, com a versão (`from`).
 */
export function UpdateCard({
  open = (url: string) => window.open(url, "_blank"),
}: {
  open?: (url: string) => void;
}) {
  const native = useNative();
  const update = usePlayer((s) => s.update);
  const old = isOldNative(native);
  useEffect(() => {
    if (!native || !old) return;
    update((p) => noteNative(p, native));
    if (!shownThisSession) {
      shownThisSession = true;
      track("update_nudge_shown", { from: native });
    }
  }, [native, old, update]);
  if (!old) return null;
  return (
    <section
      className="league-card builder-promo update-card"
      aria-label={t.title}
    >
      <div className="league-card-head">
        <span className="update-card-art" aria-hidden="true">
          <Download size={26} strokeWidth={3} />
        </span>
        <span className="league-card-text">
          <strong>{t.title}</strong>
          <small>{t.text(UPDATE_REWARD.coins)}</small>
        </span>
        <button
          type="button"
          className="builder-promo-cta"
          onClick={() => {
            track("update_nudge_tap", { from: native ?? "" });
            open(`market://details?id=${STORE_ID}`);
          }}
        >
          {t.cta}
        </button>
      </div>
    </section>
  );
}

/**
 * Quem veio de uma versão antiga e já abriu na nova ganha as moedas (uma vez), numa janela que só
 * aparece depois da recompensa diária do dia (para não abrir duas janelas juntas).
 * Medição: `update_reward_claimed` com a versão antiga (`from`) e a nova (`to`).
 */
export function UpdateRewardFlow() {
  const native = useNative();
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const [done, setDone] = useState(false);
  const dailyPending =
    player.tutorialDone && !rewardOf(player.loginReward, today()).claimed;
  if (done || dailyPending || !updateRewardDue(player, native)) return null;
  const claim = () => {
    coinSource("atualizacao");
    update((p) => claimUpdateReward(p));
    playSfx(player.sound, "win");
    buzz(player.vibration, "win");
    track("update_reward_claimed", {
      from: player.oldNative ?? "",
      to: native ?? "",
      coins: UPDATE_REWARD.coins,
    });
    setDone(true);
  };
  return (
    <div className="swap-backdrop result-backdrop daily-backdrop">
      <motion.div
        className="swap-dialog result-dialog daily-dialog update-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t.rewardTitle}
        initial={player.animations ? { opacity: 0, scale: 0.85, y: 16 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      >
        <span className="result-rays" aria-hidden="true" />
        <span className="update-dialog-coins" aria-hidden="true">
          <CoinIcon size={44} />
        </span>
        <h2>{t.rewardTitle}</h2>
        <p className="daily-sub">{t.rewardText}</p>
        <button
          type="button"
          className="button primary daily-claim"
          onClick={claim}
        >
          {t.claim(UPDATE_REWARD.coins)}
        </button>
      </motion.div>
    </div>
  );
}

/** Testes: o convite volta a contar como não mostrado. */
export function resetUpdateNudge() {
  shownThisSession = false;
}
