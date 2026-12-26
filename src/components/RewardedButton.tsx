import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clapperboard, LoaderCircle } from "lucide-react";
import { today } from "../data/catalog";
import {
  alreadyDoubled,
  videosLeft,
  type RewardedPlace,
} from "../game/rewarded";
import { usePlayer } from "../stores/player";
import {
  canOffer,
  startRewarded,
  useRewarded,
  videoOnTheWay,
  watchRewarded,
  type AdOutcome,
} from "../services/rewardedAds";
import { hasVideos } from "../services/ios";
import { track } from "../services/telemetry";
import { premiumT, rewardedT as t } from "../i18n/screens";
import { isPlus } from "../game/premium";

interface Props {
  place: RewardedPlace;
  coins: number;
  /** Fim do duelo: a partida cujas moedas o vídeo dobra (uma vez por partida). */
  doubleKey?: string;
  /** Paga dicas no lugar das moedas (aviso de moedas da Dica). */
  hints?: number;
  label: ReactNode;
  ariaLabel?: string;
  /** Texto enquanto o vídeo abre (padrão: "Abrindo o vídeo…"). */
  busyLabel?: string;
  className?: string;
  /** Ícone antes do texto (padrão: a claquete). */
  icon?: ReactNode;
  onResult?: (o: AdOutcome, coins: number) => void;
  /** Toque no botão, antes de o vídeo abrir (medição de quem chama o botão). */
  onTap?: () => void;
  /** Enfeites dentro do botão (o selo ×2 do fim do duelo). */
  children?: ReactNode;
  /**
   * Com o vídeo ainda a caminho, mostra "Carregando vídeo…" (desligado) por até estes ms em vez de
   * sumir; se ele ficar pronto nesse tempo, vira o botão normal (fim do duelo, 20/12/2026).
   */
  waitMs?: number;
}

/**
 * Botão "assistir vídeo" do vídeo premiado. Some sozinho com a opção desligada, sem vídeo carregado,
 * com o limite do dia alcançado ou com a partida já dobrada. Nunca aparece durante a vez nem no
 * tutorial: só é posto na tela inicial, na loja e no resultado do duelo.
 */
export function RewardedButton({
  place,
  coins,
  doubleKey,
  hints,
  label,
  ariaLabel,
  busyLabel = t.loading,
  className = "button rewarded-button",
  icon = <Clapperboard size={18} aria-hidden="true" />,
  onResult,
  onTap,
  children,
  waitMs = 0,
}: Props) {
  const state = usePlayer((s) => s.player.rewarded);
  // Plus: as moedas entram sem vídeo; o botão diz isso no lugar de "assistir".
  const plus = usePlayer((s) => isPlus(s.player));
  const { ready, busy } = useRewarded();
  const day = today();
  const left = videosLeft(state, day);
  const doubled = !!doubleKey && alreadyDoubled(state, day, doubleKey);
  const visible = !doubled && (busy || canOffer(ready, left));
  useEffect(() => void startRewarded(), []);
  // Espera pelo vídeo: decidida uma vez, na abertura (com vídeo a caminho e vídeos sobrando hoje).
  const [waiting, setWaiting] = useState(
    () => waitMs > 0 && !doubled && left > 0 && !plus && videoOnTheWay(),
  );
  const waitStart = useRef(Date.now());
  useEffect(() => {
    if (!waiting) return;
    track("rewarded_wait_shown", { place });
    const timer = window.setTimeout(() => {
      setWaiting(false);
      track("rewarded_wait_timeout", { place });
    }, waitMs);
    return () => window.clearTimeout(timer);
    // Só na abertura da espera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);
  useEffect(() => {
    if (!waiting || !visible) return;
    setWaiting(false);
    track("rewarded_wait_ready", {
      place,
      wait_s: String(Math.round((Date.now() - waitStart.current) / 1000)),
    });
  }, [waiting, visible, place]);
  const shown = useRef(false);
  useEffect(() => {
    if (!visible || shown.current) return;
    shown.current = true;
    track("rewarded_offer_shown", { place });
  }, [visible, place]);
  if (!visible && waiting && !doubled)
    return (
      <button
        type="button"
        className={`${className} rewarded-coming`}
        disabled
        aria-busy="true"
      >
        <LoaderCircle
          size={18}
          className="rewarded-coming-spin"
          aria-hidden="true"
        />
        {t.coming}
      </button>
    );
  if (!visible) return null;
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      aria-label={
        busy ? t.loading : plus && !hints ? premiumT.take(coins) : ariaLabel
      }
      onClick={async () => {
        onTap?.();
        const o = await watchRewarded(place, coins, doubleKey, hints);
        onResult?.(o, coins);
      }}
    >
      {icon}
      {busy ? busyLabel : label}
      {children}
    </button>
  );
}

/** Mensagem para o jogador depois do vídeo (vazia quando não há o que dizer). */
export const rewardedMessage = (o: AdOutcome, coins: number) =>
  o.earned
    ? (hasVideos() ? t.earned : t.giftEarned)(coins)
    : o.reason === "closed_early"
      ? t.closedEarly
      : o.reason === "busy"
        ? ""
        : t.failed;
