import { useEffect, useState } from "react";
import { BottomSheet } from "../../components/BottomSheet";
import {
  RewardedButton,
  rewardedMessage,
} from "../../components/RewardedButton";
import { VIDEO_HINTS, videosLeft } from "../../game/rewarded";
import { today } from "../../data/catalog";
import { canOffer, useRewarded } from "../../services/rewardedAds";
import { usePlayer } from "../../stores/player";
import { MT } from "../../i18n/match";
import { rewardedT } from "../../i18n/screens";
import { hasVideos } from "../../services/ios";
import { track } from "../../services/telemetry";

interface Props {
  /** Preço da dica agora. */
  cost: number;
  coins: number;
  /** Parâmetros dos eventos (hint_no_coins_video / hint_no_coins_close). */
  params: Record<string, string | number>;
  /** Duelo ao vivo: sem vídeo (a vez corre no relógio). */
  online: boolean;
  /** O vídeo pagou: a partida usa a dica sozinha. */
  onEarned: () => void;
  /**
   * A dica grátis desta partida ainda não foi usada (20/12/2026: muitos aparelhos nunca carregam o
   * vídeo — rede, bloqueador de anúncios — e o jogador travado saía sem nada).
   */
  freeHint?: boolean;
  /** Tocou em "Usar 1 dica grátis": a partida usa a dica sozinha. */
  onFree?: () => void;
  onClose: () => void;
}

/**
 * Tocou em Dica sem moedas (17/12/2026): antes só uma linha pequena dizia "Moedas insuficientes",
 * e o Clarity mostrou toques de raiva no botão. Agora o aviso diz quanto falta e oferece um vídeo
 * que dá 5 dicas (gastas antes das moedas); a primeira entra sozinha logo depois do vídeo.
 */
export function NoCoinsSheet({
  cost,
  coins,
  params,
  online,
  onEarned,
  freeHint = false,
  onFree,
  onClose,
}: Props) {
  const [note, setNote] = useState("");
  // Mesma regra do RewardedButton: sem vídeo carregado ou sem vídeos hoje, o botão some.
  const { ready, busy } = useRewarded();
  const left = usePlayer((s) => videosLeft(s.player.rewarded, today()));
  const video = !online && (busy || canOffer(ready, left));
  /**
   * Sem o botão do vídeo, por quê (19/12/2026: o GA4 não separava "não quis o vídeo" de "não tinha
   * vídeo"; os parâmetros numéricos chegavam vazios nas dimensões, então vão como texto).
   */
  const noVideo = online ? "duelo_ao_vivo" : left <= 0 ? "limite" : "sem_video";
  // Sem vídeo neste aparelho agora (não é o duelo ao vivo nem o limite do dia): 1 dica grátis por partida.
  const free = !video && noVideo === "sem_video" && freeHint && !!onFree;
  // Um evento próprio quando o aviso abre sem vídeo: aparece na lista de eventos sem depender de dimensão.
  useEffect(() => {
    if (!video)
      track("hint_no_coins_novideo", {
        ...params,
        reason: noVideo,
        free: free ? "true" : "false",
      });
    // Só na abertura do aviso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Fechar sem ver o vídeo: o X, tocar fora ou voltar.
  const close = (via: "fechar") => {
    track("hint_no_coins_close", {
      ...params,
      via,
      has_video: video ? "sim" : "nao",
      ...(video ? {} : { reason: noVideo }),
    });
    onClose();
  };
  return (
    <BottomSheet
      title={MT.noCoinsHintTitle}
      onClose={() => close("fechar")}
      className="no-coins-sheet"
    >
      <div className="no-coins-hero" aria-hidden="true">
        <img src="/art/plus/moedas.webp" alt="" className="no-coins-coins" />
        <img src="/art/plus/lampada.webp" alt="" className="no-coins-bulb" />
      </div>
      <p className="no-coins-title" aria-hidden="true">
        {MT.noCoinsHintTitle}
      </p>
      <p className="no-coins-text">{MT.noCoinsHintText(cost, coins)}</p>
      <div
        className="no-coins-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={cost}
        aria-valuenow={Math.min(coins, cost)}
        aria-label={MT.noCoinsHintText(cost, coins)}
      >
        <span style={{ width: `${Math.min(100, (coins / cost) * 100)}%` }} />
        <b>
          {Math.min(coins, cost)}/{cost}
        </b>
      </div>
      {video && (
        <>
          <RewardedButton
            place="hint"
            coins={0}
            hints={VIDEO_HINTS}
            label={(hasVideos() ? MT.noCoinsHintVideo : rewardedT.giftHints)(
              VIDEO_HINTS,
            )}
            className="button primary rewarded-button no-coins-video"
            icon={
              <img
                src={
                  hasVideos()
                    ? "/art/loja/video-moedas.webp"
                    : "/art/plus/lampada.webp"
                }
                alt=""
                aria-hidden="true"
                className="no-coins-video-icon"
              />
            }
            onTap={() => track("hint_no_coins_video", params)}
            onResult={(o, n) => {
              if (o.earned) onEarned();
              else setNote(rewardedMessage(o, n));
            }}
          />
          <small className="no-coins-after">
            {hasVideos() ? MT.noCoinsHintAfter : rewardedT.giftHintsAfter}
          </small>
        </>
      )}
      {free && (
        <>
          <button
            type="button"
            className="button primary no-coins-video no-coins-free"
            onClick={() => {
              track("hint_free_novideo", params);
              onFree?.();
            }}
          >
            <img
              src="/art/plus/lampada.webp"
              alt=""
              aria-hidden="true"
              className="no-coins-video-icon"
            />
            {MT.noCoinsHintFree}
          </button>
          <small className="no-coins-after">
            {hasVideos() ? MT.noCoinsHintFreeAfter : MT.noCoinsHintFreeAfterIos}
          </small>
        </>
      )}
      {note && (
        <p className="no-coins-note" role="status">
          {note}
        </p>
      )}
      <p className="no-coins-other">{MT.noCoinsHintOther}</p>
    </BottomSheet>
  );
}
