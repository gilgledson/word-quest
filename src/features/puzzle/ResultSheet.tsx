import { CLARITY_MASK } from "../../services/clarity";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, type PanInfo } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  ChevronUp,
  Clapperboard,
  Swords,
} from "lucide-react";
import { ShareResultButton } from "../../components/ShareResultButton";
import { OpponentAvatar } from "../../components/OpponentAvatar";
import { OpponentPortrait } from "../../components/OpponentPortrait";
import { CoinIcon } from "../../components/CoinIcon";
import { VictoryStars } from "../../animations/components/VictoryCelebration";
import { economy } from "../../game/crossword-engine";
import type { Mood, OpponentProfile } from "../../game/opponents";
import { track } from "../../services/telemetry";
import { resultText as t } from "../../i18n/result";
import { rewardedT } from "../../i18n/screens";
import { hasVideos } from "../../services/ios";
import {
  RewardedButton,
  rewardedMessage,
} from "../../components/RewardedButton";

export type DuelResult = "win" | "draw" | "loss";

interface Props {
  result: DuelResult;
  playerName: string;
  /** Rosto do jogador (avatar escolhido no perfil). */
  playerFace: Pick<OpponentProfile, "id">;
  rival: OpponentProfile;
  mood: Mood;
  moodKey: number;
  scores: { p: number; ai: number };
  /** Moedas da partida: positivo quando pagou, negativo quando tirou, 0 sem mudança. */
  coins: number;
  /** Estrelas ganhas (vitória na campanha). */
  stars: number;
  /** Rota e rival da próxima fase, quando há. */
  nextTo?: string;
  nextRival?: string;
  nextRivalId?: string;
  /** Texto do botão da próxima partida (padrão: "Próxima fase") e o rótulo dele com o rival. */
  nextLabel?: string;
  nextLabelVs?: (rival: string) => string;
  /** Sem revanche (o andar da torre já foi vencido: o próximo é o caminho). */
  noRematch?: boolean;
  /** Texto do botão de voltar (padrão: "Voltar", ou "Outro tema" no casual). */
  backText?: string;
  /** Aviso extra do resultado (ex.: o baú do andar da torre). */
  note?: string;
  /** Bloco extra abaixo dos avisos (ex.: a nota do tabuleiro do Crie seu tema). */
  extra?: ReactNode;
  /** Mundo aberto agora, se foi o caso. */
  unlocked?: string;
  /** Conquistas que esta partida completou. */
  achievements?: string[];
  daily: boolean;
  casual: boolean;
  /** Duelo ao vivo: a revanche chama um amigo de novo (a sala acabou). */
  online: boolean;
  backTo: string;
  /** Texto para compartilhar o resultado. */
  shareResult?: string;
  /** Atalho para o duelo online (primeiras vitórias de quem ainda não chamou um amigo). */
  invite?: boolean;
  /**
   * Convite em destaque para o duelo online (número da fase vencida): quem nunca procurou oponente.
   * Quem volta outro dia procura duelo online quase 3x mais (GA4, 10–15/12/2026).
   */
  duelPush?: number;
  /** Animações ligadas e sem "reduzir movimento". */
  enabled: boolean;
  onNext: () => void;
  onReplay: () => void;
  /** O jogador recolheu o cartão: a vez de pedir a nota na loja, por exemplo. */
  onCollapse?: () => void;
  /** Moedas que o vídeo premiado pode dobrar (0 = sem oferta: partida reaberta, tutorial…). */
  doubleCoins?: number;
  /** Partida que o vídeo dobra (uma vez só). */
  doubleKey?: string;
}

/** Cartão "Agora contra gente de verdade": abre a procura de oponente (o rival do jogo entra se ninguém aparecer). */
function DuelPush({ level }: { level: number }) {
  useEffect(() => track("online_push_shown", { level }), [level]);
  return (
    <section className="result-duel-push" aria-label={t.duelPushTitle}>
      <span className="result-duel-push-faces" aria-hidden="true">
        <img src="/art/opponents/jogador-happy.webp" alt="" draggable={false} />
        <img className="vs" src="/art/duelo/vs.webp" alt="" draggable={false} />
        <img src="/art/opponents/latina-happy.webp" alt="" draggable={false} />
      </span>
      <span className="result-duel-push-text">
        <strong>{t.duelPushTitle}</strong>
        <small>{t.duelPushSub}</small>
      </span>
      <Link
        className="button result-duel-push-cta"
        to="/online/procurar"
        onClick={() => track("online_push_click", { level })}
      >
        <Swords size={20} aria-hidden="true" />
        {t.duelPushCta}
      </Link>
    </section>
  );
}

/**
 * Fim do duelo: com o vídeo ainda carregando, o botão "Dobrar com vídeo" aparece como "Carregando
 * vídeo…" por até 15 s em vez de sumir (muitos aparelhos levam mais que a espera da abertura).
 */
export const DUEL_END_VIDEO_WAIT_MS = 15_000;

const titleOf = (result: DuelResult, rival: string) =>
  result === "win" ? t.win : result === "draw" ? t.draw : t.loss(rival);

/** Moldura do vencedor (aro dourado com louros, coroa e raios; arte gerada no ChatGPT). */
function WinnerFrame() {
  return (
    <img
      className="result-winner-frame"
      src="/art/resultado/moldura-vencedor.webp"
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

/**
 * Fim da partida em bottom sheet, no layout de docs/referencias/fim-partida-chatgpt.png: cartão
 * flutuante de borda dourada por cima da grade esmaecida, com a faixa do resultado (dourada,
 * azul-prateada ou bronze; docs/referencias/faixas-titulo-chatgpt.png), os dois jogadores
 * (o vencedor com louros e brilho), as moedas, o botão do vídeo que dobra as moedas e os botões. Arrastar para baixo (ou
 * tocar na alça) recolhe numa faixa com o placar; tocar nela ou arrastar para cima abre de novo.
 */
export function ResultSheet(props: Props) {
  const {
    result,
    playerName,
    playerFace,
    rival,
    mood,
    moodKey,
    scores,
    coins,
    stars,
    nextTo,
    nextRival,
    nextRivalId,
    nextLabel,
    nextLabelVs,
    noRematch,
    backText,
    note,
    extra,
    unlocked,
    achievements = [],
    daily,
    casual,
    online,
    backTo,
    shareResult,
    invite,
    duelPush,
    enabled,
    onNext,
    onReplay,
    onCollapse,
    doubleCoins = 0,
    doubleKey,
  } = props;
  const [videoNote, setVideoNote] = useState("");
  // Partida terminada: o cartão sobe aberto (também ao reabrir uma fase já concluída).
  const [open, setOpen] = useState(true);
  // Recolher o cartão avisa a tela (uma vez por recolhida).
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) onCollapse?.();
    wasOpen.current = open;
  }, [open, onCollapse]);
  const title = titleOf(result, rival.name);
  const card = useRef<HTMLElement>(null);
  // Ao abrir, o foco vai para o cartão (o leitor de tela anuncia o resultado). No botão, o anel de
  // foco aparecia como uma borda grossa em volta dele no celular.
  useEffect(() => {
    if (open) card.current?.focus({ preventScroll: true });
  }, [open]);
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (open && (info.offset.y > 70 || info.velocity.y > 500)) setOpen(false);
    else if (!open && (info.offset.y < -40 || info.velocity.y < -500))
      setOpen(true);
  };
  const backLabel =
    backText ?? (online ? t.back : casual ? t.otherTheme : t.back);
  // A revanche é o botão grande; com próxima fase, ela desce para a linha de baixo.
  // Desafio do dia: uma chance por dia (a revanche repetiria a grade com as palavras já vistas).
  const revanche = daily ? null : online ? (
    <Link
      className={
        nextTo ? "button result-sheet-ghost" : "button primary result-sheet-go"
      }
      to={backTo}
    >
      {t.rematch}
    </Link>
  ) : (
    <button
      type="button"
      className={
        nextTo ? "button result-sheet-ghost" : "button primary result-sheet-go"
      }
      onClick={onReplay}
      aria-label={result === "loss" ? t.rematchRetry : t.rematchReplay}
    >
      {t.rematch}
    </button>
  );
  return (
    <>
      {open && (
        <motion.div
          className="result-sheet-scrim"
          aria-hidden="true"
          initial={enabled ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          onClick={() => setOpen(false)}
        />
      )}
      <motion.section
        ref={card}
        tabIndex={-1}
        className={`result-sheet ${result} ${open ? "open" : "closed"}`}
        aria-label={t.sheet}
        data-testid="result-sheet"
        initial={enabled ? { y: "110%" } : false}
        animate={{ y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={0.25}
        dragListener={enabled}
        onDragEnd={onDragEnd}
      >
        <button
          type="button"
          className="result-sheet-handle"
          aria-expanded={open}
          aria-label={open ? t.viewBoard : t.viewResult(title)}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="result-sheet-grip" aria-hidden="true" />
          {!open && (
            <span className="result-sheet-bar" aria-hidden="true">
              <b>{title}</b>
              <span>
                {scores.p} × {scores.ai}
              </span>
              <ChevronUp size={20} />
            </span>
          )}
        </button>
        {open && (
          <div className="result-sheet-body">
            {/* Placar de um lado e avisos + botões do outro na tela deitada (palco da web); no
                celular em pé as duas partes somem do layout (`display: contents`). */}
            <div className="result-sheet-main">
              {/* Faixa do título: arte gerada no ChatGPT (public/art/resultado), o texto é do app. */}
              <h2 className={`result-ribbon ${result}`}>
                <span>{title}</span>
              </h2>
              <div className="result-duelists" aria-label={t.finalScore}>
                <span className={result === "win" ? "winner" : undefined}>
                  <span className="result-face player">
                    <OpponentAvatar opponent={playerFace} size={84} />
                    {result === "win" && <WinnerFrame />}
                  </span>
                  <b>{playerName}</b>
                  <strong className="pts player">
                    {scores.p} <small>{t.pts}</small>
                  </strong>
                </span>
                <i aria-hidden="true">×</i>
                <span className={result === "loss" ? "winner" : undefined}>
                  <span className="result-face rival">
                    <OpponentPortrait
                      opponent={rival}
                      mood={mood}
                      moodKey={moodKey}
                      size={84}
                      animate={enabled}
                    />
                    {result === "loss" && <WinnerFrame />}
                  </span>
                  <b {...CLARITY_MASK}>{rival.name}</b>
                  <strong className="pts rival">
                    {scores.ai} <small>{t.pts}</small>
                  </strong>
                </span>
              </div>
              {(coins !== 0 || stars > 0) && (
                <div className="result-sheet-rewards">
                  {coins !== 0 && (
                    <p
                      className={`result-sheet-coins ${coins < 0 ? "lost" : ""}`}
                      aria-label={
                        coins < 0
                          ? t.lossCost(-coins)
                          : daily
                            ? t.dailyReward(coins)
                            : t.duelReward(coins)
                      }
                    >
                      <CoinIcon size={26} />
                      {coins > 0 ? `+${coins}` : `−${-coins}`}{" "}
                      {t.coins(Math.abs(coins))}
                    </p>
                  )}
                  {stars > 0 && (
                    <VictoryStars count={stars} total={3} enabled={enabled} />
                  )}
                </div>
              )}
            </div>
            <div className="result-sheet-side">
              {doubleCoins > 0 && doubleKey && (
                <RewardedButton
                  place="duel_end"
                  coins={doubleCoins}
                  doubleKey={doubleKey}
                  waitMs={DUEL_END_VIDEO_WAIT_MS}
                  label={
                    <span className="result-double-text">
                      <b>
                        {hasVideos()
                          ? rewardedT.doubleTitle
                          : rewardedT.giftDouble}
                      </b>
                      <small>
                        {rewardedT.doubleTotal(
                          Math.max(coins, 0) + doubleCoins,
                        )}
                        <CoinIcon size={18} />
                      </small>
                    </span>
                  }
                  icon={
                    <span className="result-double-icon" aria-hidden="true">
                      {hasVideos() ? (
                        <Clapperboard size={26} strokeWidth={2.5} />
                      ) : (
                        <CoinIcon size={26} />
                      )}
                    </span>
                  }
                  ariaLabel={(hasVideos()
                    ? rewardedT.doubleLabel
                    : rewardedT.giftDoubleLabel)(doubleCoins)}
                  className="button rewarded-button result-sheet-double"
                  onResult={(o, c) => setVideoNote(rewardedMessage(o, c))}
                >
                  <span className="result-double-badge" aria-hidden="true">
                    ×2
                  </span>
                </RewardedButton>
              )}
              {videoNote && (
                <p className="result-sheet-note" role="status">
                  {videoNote}
                </p>
              )}
              {achievements.length > 0 && (
                <p className="result-sheet-note" role="status">
                  <Award size={18} aria-hidden="true" />
                  <span className="sr-only">
                    {t.achievements(achievements.length)}:{" "}
                  </span>
                  <b>{achievements.join(", ")}</b>
                  <span className="sr-only">{t.claimInProfile}</span>
                </p>
              )}
              {note && (
                <p className="result-sheet-note" role="status">
                  <b>{note}</b>
                </p>
              )}
              {extra}
              {unlocked && (
                <p className="result-sheet-note" role="status">
                  {t.newWorld}
                  <b>{unlocked}</b>
                  {t.newWorldEnd}
                </p>
              )}
              {daily && (
                <p className="result-sheet-hint">
                  {result === "win" ? t.dailyTomorrow : t.dailyHint}
                </p>
              )}
              {duelPush && <DuelPush level={duelPush} />}
              {invite && (
                <Link
                  className="result-sheet-note invite"
                  to="/online"
                  aria-label={t.inviteLabel}
                  onClick={() =>
                    track("online_cta_clicked", { from: "result" })
                  }
                >
                  <Swords size={18} aria-hidden="true" />
                  {t.invite}
                  <b>
                    +{economy.invite} {t.coins(economy.invite)}
                  </b>
                </Link>
              )}
              <div className="result-sheet-actions">
                {nextTo ? (
                  <Link
                    className="button primary result-sheet-go"
                    to={nextTo}
                    onClick={onNext}
                    aria-label={
                      nextRival
                        ? (nextLabelVs ?? t.nextLevelVs)(nextRival)
                        : (nextLabel ?? t.nextLevel)
                    }
                  >
                    {nextRivalId && (
                      <OpponentAvatar
                        opponent={{ id: nextRivalId }}
                        size={32}
                      />
                    )}
                    {nextLabel ?? t.nextLevel}
                    <ArrowRight size={22} aria-hidden="true" />
                  </Link>
                ) : (
                  revanche
                )}
                <div className="result-sheet-row">
                  {shareResult && (
                    // Com "Próxima fase", a linha de baixo já tem dois botões: compartilhar fica só com o ícone.
                    <ShareResultButton
                      text={shareResult}
                      label={nextTo ? "" : t.share}
                      className={`button result-sheet-ghost share${nextTo ? " icon" : ""}`}
                    />
                  )}
                  {nextTo && !noRematch && revanche}
                  <Link className="button result-sheet-ghost back" to={backTo}>
                    <ArrowLeft size={20} aria-hidden="true" /> {backLabel}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </motion.section>
    </>
  );
}
