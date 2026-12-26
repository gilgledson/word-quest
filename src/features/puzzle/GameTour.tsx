import { useMemo } from "react";
import {
  Joyride,
  type EventData,
  type Step,
  type TooltipRenderProps,
} from "react-joyride";
import { tourText as t } from "../../i18n/tutorial";

/** Visual do WordQuest: azul do botão ✓, texto escuro e cantos arredondados. */
const OPTIONS = {
  primaryColor: "#1263cf",
  textColor: "#1c2733",
  backgroundColor: "#fffdf4",
  overlayColor: "rgba(10, 40, 90, 0.66)",
  zIndex: 1500,
  skipBeacon: true,
  skipScroll: true,
  spotlightRadius: 16,
  spotlightPadding: 8,
  overlayClickAction: false as const,
  width: 300,
};
const STYLES = {
  tooltip: { borderRadius: 18, fontFamily: "inherit", padding: 4 },
  tooltipTitle: { fontWeight: 900, fontSize: 19, color: "#124fb5" },
  tooltipContent: { fontSize: 16, lineHeight: 1.45 },
  buttonPrimary: {
    borderRadius: 12,
    fontWeight: 800,
    fontSize: 15,
    padding: "10px 16px",
  },
  buttonBack: { color: "#4a5c6b", fontWeight: 700 },
  buttonSkip: { color: "#4a5c6b", fontWeight: 700 },
};
/**
 * Dicas curtas da fase 1, cada uma mostrada só quando a mecânica aparece pela primeira vez. As ações
 * (tocar a letra, confirmar) são guiadas pelo `TutorialTip`, passo a passo; aqui ficam só os conceitos.
 */
export type TipId = "inicio" | "duelo" | "pista" | "trocar";
/** Pista em jogo, para a dica da charada mostrar um exemplo de verdade. */
export type ClueExample = { clue: string; answer: string };
/**
 * Tela deitada (web e celular deitado): placar e pista ficam em colunas e não sobra altura acima ou
 * abaixo; os balões do duelo e da charada abrem ao lado, sobre o tabuleiro, para o "Entendi" caber.
 */
const landscape = () =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(orientation: landscape)").matches;
/** Lidas a cada abertura, no idioma em uso. */
const tips = (example?: ClueExample): Record<TipId, Step> => ({
  inicio: {
    // Aponta a pista escolhida e fica sobre a grade, sem cobrir o banco nem os botões.
    target: ".selected-clue",
    title: t.inicioTitle,
    content: t.inicio,
    placement: "bottom",
  },
  duelo: {
    target: ".versus-score",
    title: t.dueloTitle,
    content: t.duelo,
    placement: landscape() ? "right" : "bottom",
  },
  // Na palavra guiada o jogador só copiava AGUA; aqui ele vê que a pista é uma charada a resolver e,
  // no mesmo balão, que o banco não forma a palavra inteira (antes eram dois balões seguidos, e
  // jogadores novos fechavam o app nessa sequência).
  pista: {
    target: ".selected-word",
    title: t.pistaTitle,
    content: example ? t.pista(example.clue, example.answer) : t.pistaGeral,
    // Deitado não cabe acima nem abaixo (no celular deitado o "Entendi" saía da tela): abre ao lado.
    placement: landscape() ? "left" : "top",
  },
  trocar: {
    target: ".puzzle-tools",
    title: t.trocarTitle,
    content: t.trocar,
    placement: "top",
  },
});
const jokerSteps = (): Step[] => [
  {
    target: ".letter-bank button.joker",
    title: t.jokerTitle,
    content: t.joker,
    // Deitado o banco fica no alto da coluna da direita: acima o título saía da tela e abaixo o
    // "Entendi" (o único botão, com o resto da tela bloqueado) ficava fora do quadro de 846×421 da
    // Playgama. Ao lado, sobre o tabuleiro, cabe inteiro.
    placement: landscape() ? "left" : "top",
    buttons: ["primary"],
  },
];
const ended = (data: EventData) =>
  data.status === "finished" || data.status === "skipped";

/** Balão de uma dica avulsa: o "Dispensar" do joyride some no último passo, e aqui ele precisa existir. */
function TipTooltip({
  primaryProps,
  skipProps,
  step,
  tooltipProps,
}: TooltipRenderProps) {
  const { styles, title, content } = step;
  return (
    <div
      className="react-joyride__tooltip"
      style={styles.tooltip}
      {...tooltipProps}
      aria-labelledby="joyride-tooltip-title"
      aria-describedby="joyride-tooltip-content"
    >
      <div style={styles.tooltipContainer}>
        <h4 id="joyride-tooltip-title" style={styles.tooltipTitle}>
          {title}
        </h4>
        <div id="joyride-tooltip-content" style={styles.tooltipContent}>
          {content}
        </div>
      </div>
      <div style={styles.tooltipFooter}>
        <div style={styles.tooltipFooterSpacer}>
          <button type="button" style={styles.buttonSkip} {...skipProps} />
        </div>
        <button type="button" style={styles.buttonPrimary} {...primaryProps} />
      </div>
    </div>
  );
}
/**
 * Mostra a dica `tip` (uma por vez). "Entendi" marca só essa como vista; "Dispensar"
 * desliga todas as dicas da fase 1.
 */
export function TipTour({
  tip,
  example,
  onSeen,
  onDismissAll,
}: {
  tip: TipId | undefined;
  example?: ClueExample;
  onSeen: (tip: TipId) => void;
  onDismissAll: () => void;
}) {
  return (
    <Joyride
      key={tip ?? "nenhuma"}
      run={!!tip}
      continuous
      steps={[
        { ...tips(example)[tip ?? "inicio"], tooltipComponent: TipTooltip },
      ]}
      locale={t.locale}
      options={{ ...OPTIONS, buttons: ["skip", "primary"] }}
      styles={STYLES}
      onEvent={(data) => {
        if (!tip || !ended(data)) return;
        if (data.status === "skipped") onDismissAll();
        else onSeen(tip);
      }}
    />
  );
}
/** Apresentação do curinga, uma única vez, quando a peça chega ao banco. */
export function JokerTour({
  run,
  onFinish,
}: {
  run: boolean;
  onFinish: () => void;
}) {
  // Passos estáveis entre renderizações (o idioma não muda durante a sessão).
  const steps = useMemo(() => jokerSteps(), []);
  return (
    <Joyride
      run={run}
      continuous
      steps={steps}
      locale={t.locale}
      options={OPTIONS}
      styles={STYLES}
      onEvent={(data) => {
        if (ended(data)) onFinish();
      }}
    />
  );
}
