import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { Pointer } from "lucide-react";
import type { Tile } from "../../game/crossword-engine";
import type { GuidedState } from "./tutorialPick";
import { complementRects, padBox, unionBox, type Box } from "./coachGeometry";
import { coachText as t } from "../../i18n/tutorial";
import { stageRect, stageSize } from "../../web/stage";

interface Props {
  guide: GuidedState;
  /** A palavra guiada por extenso (ex.: "JOGO"). */
  word: string;
  /** Pista da palavra guiada, mostrada antes de pedir as letras. */
  clue: string;
  /** O jogador já viu a pista (o primeiro passo); antes disso o banco fica escuro. */
  clueSeen: boolean;
  onClueSeen: () => void;
  /** Peças do banco agora (a mãozinha procura uma com a próxima letra). */
  rack: Tile[];
  /** Pontos reais do ✓ quando a palavra está inteira (prévia do motor). */
  gained?: number;
  /** Animações ligadas e sem "reduzir movimento". */
  animated: boolean;
  /** Dedo apertado numa peça: a mãozinha sai do caminho. */
  pressing: boolean;
  onSkip: () => void;
  /** Aviso curto no topo do balão (ex.: letra digitada que não está no banco). */
  alert?: string;
  /**
   * Outros modos (Construtor): o que o primeiro passo destaca no lugar da pista, casas já no
   * tabuleiro que fazem parte da palavra (entram no recorte) e textos próprios dos balões.
   */
  introTarget?: string;
  extraCells?: string[];
  /** A letra certa já foi escolhida: a mão toca a casa marcada (Construtor: letra e depois casa). */
  handOnCell?: boolean;
  /**
   * Banco de letras livre já no passo da pista: tocar a letra certa põe a letra e passa do balão.
   * Antes o banco ficava barrado até o "Entendi", e quem ia direto às letras achava que travou
   * (Playgama, 22/12/2026: 65% saíam da fase 1 sem pôr letra).
   */
  bankOpenOnClue?: boolean;
  /**
   * Começa já nas letras, sem o balão de texto da pista: a pista e as casas ficam acesas no
   * tabuleiro, a mãozinha toca a primeira letra e o balão vira só "Próxima letra · 0 de 4". O
   * "Pular" só aparece depois de um tempo ou da primeira letra (Playgama, 23/12/2026: 57% saíam
   * no balão da pista sem tocar em nada, metade em menos de 10 s; 5 de 22 apertavam Pular e saíam).
   */
  startOnLetters?: boolean;
  /**
   * Nome do rival no primeiro duelo: uma linha de boas-vindas em cima do primeiro gesto. Fica no
   * mesmo balão (sem outro toque antes de jogar) e some na primeira letra.
   */
  welcome?: string;
  /**
   * Segunda palavra guiada (`startOnLetters`): o balão mostra a charada resolvida ("Some da vista"
   * é SUMIR) no lugar do balão "Resolva a charada", que travava a tela logo depois da primeira
   * palavra (Playgama, 23/12/2026: a maioria dos que faziam a 1ª palavra saía ali).
   */
  riddle?: boolean;
  /**
   * Guia livre (resto do primeiro duelo, depois das duas palavras guiadas): o mesmo balão, os anéis
   * e a mãozinha, mas sem escurecer a tela nem barrar toque nenhum; o botão do canto oculta o guia
   * de vez (`onSkip`). O balão não segura toques: dá para tocar e soltar peças por baixo dele.
   */
  free?: boolean;
  copy?: {
    introTitle?: ReactNode;
    intro?: ReactNode;
    wordTitle?: ReactNode;
    word?: ReactNode;
  };
}
type Geo = {
  w: number;
  h: number;
  word?: Box;
  clue?: Box;
  bank?: Box;
  confirm?: Box;
  next?: Box;
  tile?: Box;
};
const PAD = 6;
/** Sem balão de texto, o "Pular" aparece depois disso (ou da primeira letra). */
export const SKIP_DELAY_MS = 8000;
/** Ritmo do arraste da 1ª letra: a mão entra, aperta, leva até a casa e some. */
const DRAG_TIMING = {
  duration: 2.1,
  times: [0, 0.2, 0.32, 0.78, 1],
  ease: "easeInOut" as const,
  repeat: Infinity,
  repeatDelay: 0.4,
};
/** Mouse ou trackpad (computador): o texto diz "clique" e lembra que dá para digitar. */
const finePointer = () =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(pointer: fine)").matches;
const boxOf = (selector: string): Box | undefined => {
  const el = document.querySelector(selector);
  if (!el) return undefined;
  const r = stageRect(el);
  return r.width && r.height
    ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    : undefined;
};
const center = (b: Box) => ({
  x: (b.left + b.right) / 2,
  y: (b.top + b.bottom) / 2,
});

/**
 * Primeira jogada guiada do tutorial: escurece a tela, deixa livres só as casas da palavra e o
 * banco (depois, o ✓) e mostra com uma mãozinha qual letra levar para qual casa. Os toques fora
 * dos recortes são barrados por uma camada própria; a regra de verdade (só a palavra guiada, só a
 * letra certa) fica na partida, então o escuro é só apresentação.
 */
export function TutorialCoach({
  guide,
  word,
  clue,
  clueSeen,
  onClueSeen,
  rack,
  gained,
  animated,
  pressing,
  onSkip,
  alert,
  introTarget = ".board .selected-clue",
  extraCells = [],
  handOnCell = false,
  bankOpenOnClue = false,
  startOnLetters = false,
  welcome,
  riddle = false,
  free = false,
  copy,
}: Props) {
  const confirmStep = guide.complete;
  // Sem balão de texto, o Pular espera: quem abriu e ainda não leu não pula sem querer.
  const [skipReady, setSkipReady] = useState(!startOnLetters || free);
  useEffect(() => {
    if (skipReady) return;
    const id = window.setTimeout(() => setSkipReady(true), SKIP_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [skipReady]);
  // Guia livre: no passo do ✓ o balão é só a linha "Toque em ✓" (ele fica sobre os botões da vez).
  const showSkip = free
    ? !confirmStep
    : skipReady || guide.filled > 0 || confirmStep;
  const greeting =
    startOnLetters && !confirmStep && guide.filled === 0 ? welcome : undefined;
  // Primeiro passo: a pista e as casas, antes de qualquer letra (antes o tutorial já abria pedindo
  // as letras, e o jogador copiava AGUA sem ligar a palavra à pista).
  const clueStep =
    !startOnLetters && !confirmStep && !clueSeen && guide.filled === 0;
  const nextTile =
    !confirmStep && !clueStep && guide.next
      ? rack.find((t) => !t.joker && t.letter === guide.next!.letter)
      : undefined;
  const [geo, setGeo] = useState<Geo | null>(null);
  // Altura do balão, para escolher onde ele cabe sem cobrir a palavra.
  const bubble = useRef<HTMLDivElement>(null);
  const [bubbleH, setBubbleH] = useState(150);
  // Remede quando o conteúdo do balão muda (passo, contador) ou a tela muda de tamanho.
  useLayoutEffect(() => {
    const h = bubble.current?.offsetHeight;
    if (h) setBubbleH(h);
  }, [confirmStep, clueStep, guide.filled, geo?.w, geo?.h]);
  const measure = useCallback(() => {
    const cells = [...guide.cells.map((c) => c.key), ...extraCells]
      .map((key) => boxOf(`.board [data-cell="${key}"]`))
      .filter((b): b is Box => !!b);
    setGeo({
      w: stageSize().w,
      h: stageSize().h,
      word: unionBox(cells),
      clue: boxOf(introTarget),
      bank: boxOf(".letter-bank"),
      confirm: boxOf(".confirm-button"),
      next: guide.next && boxOf(`.board [data-cell="${guide.next.key}"]`),
      tile: nextTile && boxOf(`.letter-bank [data-tile="${nextTile.id}"]`),
    });
    // extraCells chega como lista nova a cada render: a chave em texto não remede à toa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide.cells, guide.next, nextTile, introTarget, extraCells.join(" ")]);
  // Mede já e de novo sempre que algo pode ter mudado de lugar: tamanho da tela, rotação, rolagem,
  // grade e banco (inclusive a entrada animada das peças, por isso as medidas atrasadas).
  useLayoutEffect(() => {
    measure();
    const later = [200, 600, 1200].map((ms) => window.setTimeout(measure, ms));
    const ro =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => measure());
    for (const sel of [".board", ".letter-bank", ".puzzle-tools"]) {
      const el = document.querySelector(sel);
      if (el) ro?.observe(el);
    }
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      later.forEach((t) => window.clearTimeout(t));
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure, guide.filled, rack.length]);
  // Sem medida ainda (ou grade fora da tela): só o balão, sem escurecer nada.
  const holes = (
    confirmStep
      ? [geo?.word, geo?.confirm]
      : clueStep
        ? bankOpenOnClue
          ? [geo?.clue, geo?.word, geo?.bank]
          : [geo?.clue, geo?.word]
        : startOnLetters
          ? [geo?.clue, geo?.word, geo?.bank]
          : [geo?.word, geo?.bank]
  )
    .filter((b): b is Box => !!b)
    .map((b) => padBox(b, PAD, geo!.w, geo!.h));
  const blocks =
    !free && geo && holes.length ? complementRects(geo.w, geo.h, holes) : [];
  // Balão encostado acima do banco (ou do ✓), dentro da tela.
  const anchor = confirmStep ? geo?.confirm : geo?.bank;
  // A mão toca onde o texto manda tocar: a próxima letra do banco (a casa de destino fica só com o
  // anel) e, no fim, o ✓. Antes ela "arrastava" até a grade enquanto o texto dizia "Toque".
  // Primeiro gesto da partida: a letra certa ganha um farol (anel grosso que cresce e brilha) e a
  // mão escura chega na hora, desliza até ela e aperta, sem pausa longa. A mão branca sobre a peça
  // creme quase sumia (Playgama, 25/12/2026: 47% começavam o tutorial e saíam sem pôr letra).
  const firstGesture =
    startOnLetters && !free && !confirmStep && !clueStep && guide.filled === 0;
  const tap = clueStep
    ? undefined
    : confirmStep
      ? geo?.confirm && center(geo.confirm)
      : handOnCell
        ? geo?.next && center(geo.next)
        : geo?.tile &&
          (firstGesture
            ? // Toca a parte de baixo da peça: o dedo não esconde a letra que o balão pede.
              {
                x: center(geo.tile).x,
                y: geo.tile.top + (geo.tile.bottom - geo.tile.top) * 0.78,
              }
            : center(geo.tile));
  const showHand = !pressing && !!tap;
  // No primeiro gesto a mão aperta a peça e arrasta até a casa (o dono pediu o caminho à vista;
  // tocar também funciona, então o texto segue "Toque na letra").
  const drag =
    firstGesture && tap && geo?.tile && geo.next
      ? {
          from: center(geo.tile),
          to: center(geo.next),
          // A ponta do dedo fica no pé da peça (abaixo do centro): a letra segue à vista.
          dy: (geo.tile.bottom - geo.tile.top) * 0.28,
        }
      : undefined;
  // A mãozinha some no gesto e volta depois de uma pausa (sem competir com o dedo).
  const [handKey, setHandKey] = useState(0);
  useEffect(() => {
    if (!pressing) setHandKey((k) => k + 1);
  }, [pressing, guide.filled, handOnCell]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="coach"
      data-step={confirmStep ? "confirm" : clueStep ? "clue" : "word"}
      data-free={free || undefined}
    >
      {geo && !free && (
        <svg
          className="coach-dim"
          width={geo.w}
          height={geo.h}
          aria-hidden="true"
        >
          <defs>
            <mask id="coach-mask">
              <rect width={geo.w} height={geo.h} fill="white" />
              {holes.map((b, i) => (
                <rect
                  key={i}
                  x={b.left}
                  y={b.top}
                  width={b.right - b.left}
                  height={b.bottom - b.top}
                  rx={14}
                  fill="black"
                />
              ))}
            </mask>
          </defs>
          <rect
            width={geo.w}
            height={geo.h}
            fill="rgba(8, 24, 52, 0.74)"
            mask="url(#coach-mask)"
          />
        </svg>
      )}
      {blocks.map((b, i) => (
        <div
          key={i}
          className="coach-block"
          data-testid="coach-block"
          style={{
            left: b.left,
            top: b.top,
            width: b.right - b.left,
            height: b.bottom - b.top,
          }}
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
        />
      ))}
      {clueStep && geo?.clue && (
        <span
          className={`coach-ring ${animated ? "pulse" : ""}`}
          style={ringStyle(geo.clue)}
          aria-hidden="true"
        />
      )}
      {!confirmStep && !clueStep && geo?.next && (
        <span
          className={`coach-ring ${animated ? "pulse" : ""}`}
          style={ringStyle(geo.next)}
          aria-hidden="true"
        />
      )}
      {!confirmStep && geo?.tile && (
        <span
          className={[
            "coach-ring tile",
            animated && "pulse",
            firstGesture && "first",
          ]
            .filter(Boolean)
            .join(" ")}
          style={ringStyle(geo.tile, firstGesture ? 5 : 3)}
          aria-hidden="true"
          data-testid={firstGesture ? "coach-first-tile" : undefined}
        />
      )}
      {showHand && drag && animated ? (
        // Só a mão: entra de baixo, aperta a peça, arrasta até a casa e some ao chegar.
        <motion.span
          key={handKey}
          className="coach-drag"
          data-testid="coach-drag"
          aria-hidden="true"
          initial={false}
          style={{ left: 0, top: 0 }}
          animate={{
            x: [
              drag.from.x + 34,
              drag.from.x,
              drag.from.x,
              drag.to.x,
              drag.to.x,
            ],
            y: [
              drag.from.y + 30,
              drag.from.y,
              drag.from.y,
              drag.to.y,
              drag.to.y,
            ],
            opacity: [0, 1, 1, 1, 0],
          }}
          transition={DRAG_TIMING}
        >
          <motion.span
            className="coach-hand first"
            data-testid="coach-hand"
            initial={false}
            style={{ left: 0, top: drag.dy }}
            animate={{ scale: [1, 1, 0.8, 0.8, 1] }}
            transition={DRAG_TIMING}
          >
            <Pointer size={42} strokeWidth={2.2} />
          </motion.span>
        </motion.span>
      ) : (
        showHand && (
          <motion.span
            key={handKey}
            className={`coach-hand${firstGesture ? " first" : ""}`}
            data-testid="coach-hand"
            aria-hidden="true"
            initial={false}
            style={{ left: 0, top: 0 }}
            animate={{
              x: tap!.x,
              y: tap!.y,
              scale: animated ? [1, 0.82, 1] : 1,
              opacity: 1,
            }}
            transition={
              animated
                ? {
                    duration: 0.9,
                    repeat: Infinity,
                    repeatDelay: 1.4,
                    delay: 0.6,
                  }
                : { duration: 0 }
            }
          >
            <Pointer size={firstGesture ? 42 : 34} strokeWidth={2.2} />
          </motion.span>
        )
      )}
      <div
        className={[
          "coach-bubble",
          startOnLetters && (free || !confirmStep) && "compact",
          // Com as boas-vindas o lugar do Pular já fica guardado: a frase é longa e, quando ele
          // aparecia, ela ganhava uma linha e o balão crescia por cima do banco.
          !showSkip && !greeting && "no-skip",
        ]
          .filter(Boolean)
          .join(" ")}
        role="region"
        aria-label={t.region}
        aria-live="polite"
        ref={bubble}
        style={bubbleStyle(geo, anchor, geo?.word, bubbleH, free)}
      >
        {alert && (
          <p className="coach-alert" role="status">
            {alert}
          </p>
        )}
        {clueStep ? (
          <>
            <b>{copy?.introTitle ?? t.clueTitle}</b>
            <p>
              {copy?.intro ?? (
                <>
                  {t.clueBefore(clue)}
                  <strong>{word}</strong>
                  {t.clueAfter}
                </>
              )}
            </p>
            <button type="button" className="coach-go" onClick={onClueSeen}>
              {t.clueGo}
            </button>
          </>
        ) : confirmStep ? (
          <>
            {!free && <b>{t.complete}</b>}
            <p>
              {t.tapConfirm}
              {gained ? (
                <>
                  : <strong>{t.points(gained)}</strong>
                </>
              ) : null}
              .
            </p>
          </>
        ) : startOnLetters ? (
          <>
            {greeting && <p className="coach-welcome">{t.welcome(greeting)}</p>}
            {riddle && (
              <p className="coach-riddle">
                {t.riddle(clue)}
                <strong>{word}</strong>
              </p>
            )}
            <p className="coach-progress">
              {guide.next &&
                (guide.filled === 0 && !free ? (
                  // Primeiro gesto dito com todas as letras: o verbo certo para o aparelho e, no
                  // computador, que dá para digitar (Playgama 25/12: quase metade saía sem pôr letra).
                  <span className="coach-first">
                    {finePointer() ? t.clickLetter : t.tapLetter}
                    <strong>{guide.next.letter}</strong>
                    {finePointer() && t.orType}
                  </span>
                ) : (
                  <span>
                    {t.nextLetter}
                    <strong>{guide.next.letter}</strong>
                  </span>
                ))}
              {/* "0 de 4 letras" só disputava espaço com a instrução do primeiro gesto. */}
              {!free && guide.filled > 0 && (
                <span>{t.progress(guide.filled, guide.cells.length)}</span>
              )}
            </p>
          </>
        ) : (
          <>
            <b>{copy?.wordTitle ?? t.firstWord}</b>
            <p>
              {copy?.word ?? (
                <>
                  {t.dragBefore}
                  <strong>{word}</strong>
                  {t.dragAfter}
                </>
              )}
            </p>
            <p className="coach-progress">
              {guide.next && (
                <span>
                  {t.nextLetter}
                  <strong>{guide.next.letter}</strong>
                </span>
              )}
              <span>{t.progress(guide.filled, guide.cells.length)}</span>
            </p>
          </>
        )}
        {showSkip && (
          <button type="button" className="coach-skip" onClick={onSkip}>
            {free ? t.hide : t.skip}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
function ringStyle(b: Box, gap = 3) {
  return {
    left: b.left - gap,
    top: b.top - gap,
    width: b.right - b.left + gap * 2,
    height: b.bottom - b.top + gap * 2,
  };
}
/**
 * Onde o balão cabe sem cobrir a palavra: acima do banco (ou do ✓), abaixo da palavra, acima dela
 * ou, sem lugar melhor, no alto da tela. Na horizontal fica sobre a coluna da área destacada.
 * No guia livre (`free`) ele não passa da largura do banco.
 */
function bubbleStyle(
  geo: Geo | null,
  anchor: Box | undefined,
  word: Box | undefined,
  height: number,
  free = false,
) {
  if (!geo || !anchor) return { left: 12, right: 12, bottom: 16 };
  // Guia livre: o balão fica na largura do banco (na tela larga, só a coluna dele) para não cobrir
  // o tabuleiro, que segue em jogo.
  const width = Math.min(
    340,
    geo.w - 24,
    free ? Math.max(200, anchor.right - anchor.left + 16) : Infinity,
  );
  const mid = (anchor.left + anchor.right) / 2;
  const left = Math.max(12, Math.min(geo.w - width - 12, mid - width / 2));
  const GAP = 12;
  const clear = (top: number) =>
    top >= 8 &&
    top + height <= geo.h - 8 &&
    (!word ||
      left + width <= word.left ||
      left >= word.right ||
      top >= word.bottom + 8 ||
      top + height <= word.top - 8);
  const options = [
    anchor.top - GAP - height,
    word ? word.bottom + GAP : -1,
    word ? word.top - GAP - height : -1,
  ];
  const top =
    options.find((t) => clear(t) && t + height <= anchor.top - 4) ??
    options.find(clear) ??
    8;
  return { left, width, top };
}
