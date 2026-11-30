import { useEffect, useState } from "react";
import { RewardedButton, rewardedMessage } from "../components/RewardedButton";
import { today } from "../data/catalog";
import { REWARDED, videosLeft } from "../game/rewarded";
import { canOffer, startRewarded, useRewarded } from "../services/rewardedAds";
import { playSfx } from "../services/sound";
import { usePlayer } from "../stores/player";
import { homeT as t, rewardedT } from "../i18n/screens";

/** Quanto tempo o aviso depois do vídeo fica no balão do botão flutuante. */
export const VIDEO_NOTE_MS = 3500;

/**
 * Botão flutuante "Ganhe moedas grátis" da tela inicial (no canto, acima da barra de baixo): a
 * claquete com moedas e "+30". Só aparece quando há vídeo carregado e o limite do dia ainda não
 * acabou; depois do vídeo, um balão diz o que aconteceu.
 */
export function HomeVideoButton() {
  const sound = usePlayer((s) => s.player.sound);
  const left = usePlayer((s) => videosLeft(s.player.rewarded, today()));
  const { ready, busy } = useRewarded();
  const [note, setNote] = useState("");
  // Carrega o vídeo ao abrir a tela inicial (o botão só aparece quando ele estiver pronto).
  useEffect(() => void startRewarded(), []);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(""), VIDEO_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [note]);
  const offered = busy || canOffer(ready, left);
  if (!offered && !note) return null;
  return (
    <div className="home-video-fab">
      <p className="home-video-note" role="status">
        {note}
      </p>
      {offered && (
        <RewardedButton
          place="home"
          coins={REWARDED.coins}
          label=""
          busyLabel=""
          ariaLabel={rewardedT.watch(REWARDED.coins)}
          className="home-video-fab-button"
          icon={
            <>
              <img
                className="home-video-fab-art"
                src="/art/loja/video-moedas.webp"
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <span className="home-video-fab-coins" aria-hidden="true">
                {t.videoFab(REWARDED.coins)}
              </span>
            </>
          }
          onResult={(o, coins) => {
            setNote(
              o.earned ? t.videoEarned(coins) : rewardedMessage(o, coins),
            );
            if (o.earned) playSfx(sound, "buy");
          }}
        />
      )}
    </div>
  );
}
