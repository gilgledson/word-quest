import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import {
  animate,
  motion,
  useMotionValue,
  type MotionStyle,
  type PanInfo,
} from "motion/react";
import { RewardedButton, rewardedMessage } from "../components/RewardedButton";
import { today } from "../data/catalog";
import { REWARDED, videosLeft } from "../game/rewarded";
import { canOffer, startRewarded, useRewarded } from "../services/rewardedAds";
import { playSfx } from "../services/sound";
import { usePlayer } from "../stores/player";
import { homeT as t, rewardedT } from "../i18n/screens";

/** Quanto tempo o aviso depois do vídeo fica no balão do botão flutuante. */
export const VIDEO_NOTE_MS = 3500;

/** Onde o botão flutuante fica: o lado da tela e a altura (fração da tela, do meio do botão). */
export interface FabSpot {
  side: "left" | "right";
  y: number;
}
/**
 * Lugar inicial: borda direita, embaixo (acima da barra de baixo). No meio da tela ele cobria o baú
 * e o texto do card da Aventura (revisão visual de 30/11/2026).
 */
export const FAB_DEFAULT: FabSpot = { side: "right", y: 0.78 };
/** Faixa de altura permitida: longe do topo (moedas, sino) e da barra de baixo. */
export const FAB_MIN_Y = 0.14;
export const FAB_MAX_Y = 0.8;
/** Quanto o dedo precisa andar para virar arrasto (menos que isso é toque e abre o vídeo). */
export const FAB_DRAG_PX = 8;

/** Onde o botão gruda ao ser solto em (x, y): a borda mais perto, na altura do dedo. */
export function dropSpot(x: number, y: number, w: number, h: number): FabSpot {
  const frac = h > 0 ? y / h : FAB_DEFAULT.y;
  return {
    side: x < w / 2 ? "left" : "right",
    y: Math.min(FAB_MAX_Y, Math.max(FAB_MIN_Y, frac)),
  };
}

/** Quanto do embalo conta ao jogar o botão (segundos de "voo" na velocidade da soltura). */
export const FAB_FLING_S = 0.2;

/**
 * Onde o botão para ao ser jogado: o ponto da soltura mais o embalo (velocidade × FAB_FLING_S), na
 * borda mais perto desse ponto. Um peteleco rápido leva o botão para o outro lado.
 */
export function flingSpot(
  point: { x: number; y: number },
  velocity: { x: number; y: number },
  w: number,
  h: number,
): FabSpot {
  return dropSpot(
    point.x + velocity.x * FAB_FLING_S,
    point.y + velocity.y * FAB_FLING_S,
    w,
    h,
  );
}

const SPOT_KEY = "wq-video-fab";
function loadSpot(): FabSpot {
  try {
    const v = JSON.parse(
      localStorage.getItem(SPOT_KEY) ?? "null",
    ) as Partial<FabSpot> | null;
    if (
      v &&
      (v.side === "left" || v.side === "right") &&
      typeof v.y === "number"
    )
      return dropSpot(v.side === "left" ? 0 : 1, v.y, 1, 1);
  } catch {
    /* Sem armazenamento: fica no lugar padrão. */
  }
  return FAB_DEFAULT;
}
function saveSpot(spot: FabSpot) {
  try {
    localStorage.setItem(SPOT_KEY, JSON.stringify(spot));
  } catch {
    /* Sem armazenamento: o lugar vale só até fechar o app. */
  }
}

/**
 * Arrastar e jogar o botão flutuante (arrasto da Motion): ele segue o dedo e, ao soltar, vai com
 * uma mola até a borda escolhida pelo ponto da soltura mais o embalo (o lugar fica guardado no
 * aparelho). Um arrasto não conta como toque no botão.
 */
/** Folga entre o botão e a borda da tela (e da coluna do app, em telas largas). */
const FAB_EDGE_PX = 4;
/** Largura máxima da coluna do app (a mesma da barra de baixo). */
const APP_MAX_PX = 680;
const FAB_SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;

/** Canto de cima à esquerda do botão (px na tela) para ficar em `spot`. */
export function fabPoint(
  spot: FabSpot,
  size: { w: number; h: number },
  screen: { w: number; h: number },
) {
  const column = Math.max(0, (screen.w - APP_MAX_PX) / 2);
  return {
    x:
      spot.side === "left"
        ? column + FAB_EDGE_PX
        : screen.w - column - FAB_EDGE_PX - size.w,
    y: spot.y * screen.h - size.h / 2,
  };
}

function useFabDrag(shown: boolean) {
  const [spot, setSpot] = useState(loadSpot);
  const ref = useRef<HTMLDivElement>(null);
  // A posição inteira é da Motion (x, y em px na tela): arrastar e voltar à borda são o mesmo
  // movimento, sem trocar de âncora no meio (o botão não pula).
  const x = useMotionValue(-9999);
  const y = useMotionValue(-9999);
  const dragged = useRef(false);
  const spotRef = useRef(spot);
  const place = (s: FabSpot, animated: boolean) => {
    const el = ref.current;
    if (!el) return;
    const to = fabPoint(
      s,
      { w: el.offsetWidth, h: el.offsetHeight },
      { w: window.innerWidth, h: window.innerHeight },
    );
    if (animated) {
      void animate(x, to.x, FAB_SPRING);
      void animate(y, to.y, FAB_SPRING);
    } else {
      x.set(to.x);
      y.set(to.y);
    }
  };
  // No lugar guardado ao aparecer, e de novo quando a tela muda de tamanho (girar o celular).
  useLayoutEffect(() => {
    if (!shown) return;
    place(spotRef.current, false);
    const onResize = () => place(spotRef.current, false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  return {
    ref,
    spot,
    style: { x, y },
    drag: {
      drag: true,
      dragMomentum: false,
      whileDrag: { scale: 1.08 },
      onDragStart() {
        dragged.current = true;
      },
      onDragEnd(_: unknown, info: PanInfo) {
        const next = flingSpot(
          info.point,
          info.velocity,
          window.innerWidth,
          window.innerHeight,
        );
        spotRef.current = next;
        setSpot(next);
        saveSpot(next);
        place(next, true);
        // O clique que o navegador manda ao soltar não abre o vídeo.
        window.setTimeout(() => (dragged.current = false), 400);
      },
    },
    onClickCapture(e: MouseEvent) {
      if (!dragged.current) return;
      dragged.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/**
 * Botão flutuante "Ganhe moedas grátis" da tela inicial (na borda direita, embaixo; o
 * jogador pode arrastá-lo para qualquer lado): a claquete com moedas e "+30". Só aparece quando há
 * vídeo carregado e o limite do dia ainda não acabou; depois do vídeo, um balão diz o que aconteceu.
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
  const {
    ref: fabRef,
    spot,
    style: fabStyle,
    drag,
    onClickCapture,
  } = useFabDrag(offered || !!note);
  if (!offered && !note) return null;
  return (
    <motion.div
      ref={fabRef}
      className={`home-video-fab ${spot.side}`}
      style={fabStyle as MotionStyle}
      {...drag}
      onClickCapture={onClickCapture}
    >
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
    </motion.div>
  );
}
