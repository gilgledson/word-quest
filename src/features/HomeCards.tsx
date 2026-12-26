import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { StarterOfferBanner, useStarterOfferUp } from "./CoinPacks";
import { DuelHomeBanner } from "./DuelHome";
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
import { Play } from "lucide-react";
import {
  canOffer,
  startRewarded,
  useRewarded,
  type AdOutcome,
} from "../services/rewardedAds";
import { hasVideos } from "../services/ios";
import { playSfx } from "../services/sound";
import { usePlayer } from "../stores/player";
import { homeT as t, rewardedT } from "../i18n/screens";
import { useHomeLoading } from "./League";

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

/** Retângulo na tela (px). */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/**
 * O que o botão flutuante não pode cobrir: botões e títulos da tela inicial, o topo, a barra e o
 * banner do "Crie seu tema" inteiro (a arte fica no canto onde o botão costuma ficar).
 */
const FAB_AVOID =
  ".app-home main a, .app-home main button, .app-home main h2, .app-home main small, .app-home main .home-tema-card:not(.measuring), .app-home .bottom-nav, .app-home > header";
/** Folga mínima entre o botão flutuante e um botão da tela. */
const FAB_GAP_PX = 6;
const overlaps = (a: Box, b: Box) =>
  a.left < b.right + FAB_GAP_PX &&
  a.right > b.left - FAB_GAP_PX &&
  a.top < b.bottom + FAB_GAP_PX &&
  a.bottom > b.top - FAB_GAP_PX;

/**
 * Lugar livre mais perto de `spot`: se o botão ali cobriria um botão da tela (o "Continuar aventura"
 * em 360×800), ele escorrega para cima ou para baixo no mesmo lado até o espaço livre mais perto,
 * dentro da faixa permitida; sem espaço nesse lado, tenta o outro. Sem lugar livre, fica onde estava.
 */
export function freeSpot(
  spot: FabSpot,
  size: { w: number; h: number },
  screen: { w: number; h: number },
  obstacles: Box[],
): FabSpot {
  const clear = (s: FabSpot) => {
    const at = fabPoint(s, size, screen);
    const box = {
      left: at.x,
      top: at.y,
      right: at.x + size.w,
      bottom: at.y + size.h,
    };
    return !obstacles.some((o) => overlaps(box, o));
  };
  if (clear(spot) || screen.h <= 0) return spot;
  const step = 4 / screen.h;
  const other = spot.side === "left" ? "right" : "left";
  for (const side of [spot.side, other] as const)
    for (let d = 0; d <= FAB_MAX_Y - FAB_MIN_Y; d += step)
      for (const y of [spot.y - d, spot.y + d]) {
        if (y < FAB_MIN_Y || y > FAB_MAX_Y) continue;
        if (clear({ side, y })) return { side, y };
      }
  return spot;
}
/** Retângulos dos botões da tela inicial (menos o próprio botão flutuante). */
function homeObstacles(self: HTMLElement | null): Box[] {
  return [...document.querySelectorAll<HTMLElement>(FAB_AVOID)]
    .filter((el) => !self?.contains(el) && el.offsetParent !== null)
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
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
    const size = { w: el.offsetWidth, h: el.offsetHeight };
    const screen = { w: window.innerWidth, h: window.innerHeight };
    // O lugar escolhido (ou o padrão) é guardado como está; só a posição na tela desvia dos botões.
    const to = fabPoint(
      freeSpot(s, size, screen, homeObstacles(el)),
      size,
      screen,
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
    // Os cards mudam de altura depois (rivais da liga, arte): o botão confere de novo o lugar.
    const main = document.querySelector(".app-home main");
    const watch =
      main && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => place(spotRef.current, true))
        : undefined;
    if (main) {
      watch?.observe(main);
      for (const child of main.children) watch?.observe(child);
    }
    return () => {
      window.removeEventListener("resize", onResize);
      watch?.disconnect();
    };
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
 * O banner cabe inteiro abaixo dos outros cards, sem rolar? Mede o banner contra o fim da área
 * (o `main`) e mede de novo quando qualquer card muda de tamanho (arte carregada, giro da tela).
 * Enquanto não cabe, o banner fica fora do fluxo (`.measuring`), só para ter a altura.
 * `null` antes da primeira medida: nenhum botão de vídeo aparece até saber onde ele vai.
 */
export function useBannerFits(active: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [fits, setFits] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    const area = card?.parentElement;
    if (!active || !card || !area) return;
    // Conta pelo card de cima (o do mundo) + o espaço + a altura do banner: assim a conta é a
    // mesma com o banner na tela ou fora do fluxo (escondido, ele não pode criar rolagem).
    const measure = () => {
      const style = getComputedStyle(area);
      const box = area.getBoundingClientRect();
      const above = card.previousElementSibling?.getBoundingClientRect();
      const top = above
        ? above.bottom + (parseFloat(style.rowGap) || 0)
        : box.top + (parseFloat(style.paddingTop) || 0);
      // A barra de baixo é fixa e fica por cima do fim da área: o banner tem de acabar antes dela.
      const bar = document
        .querySelector(".game-tabbar")
        ?.getBoundingClientRect().top;
      const end = Math.min(
        box.bottom - (parseFloat(style.paddingBottom) || 0),
        bar ?? Infinity,
      );
      setFits(top + card.getBoundingClientRect().height <= end + 1);
    };
    measure();
    const watch =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    watch?.observe(area);
    for (const child of area.children) watch?.observe(child);
    window.addEventListener("resize", measure);
    return () => {
      watch?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [active]);
  return { ref, fits };
}

/**
 * Vídeo premiado da tela inicial. Em celulares altos, onde cabe sem rolar, é o banner verde
 * "Ganhe moedas grátis" abaixo do card do mundo; quando não cabe, vira o botão flutuante arrastável.
 */
export function HomeVideo() {
  const sound = usePlayer((s) => s.player.sound);
  const left = usePlayer((s) => videosLeft(s.player.rewarded, today()));
  const { ready, busy, loading } = useRewarded();
  const [note, setNote] = useState("");
  // Shimmer até o vídeo E a liga chegarem: o banner e o card da liga aparecem juntos.
  const homeLoading = useHomeLoading();

  // Carrega o vídeo ao abrir a tela inicial (o vídeo só aparece quando ele estiver pronto).
  useEffect(() => void startRewarded(), []);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(""), VIDEO_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [note]);
  const videoUp = busy || canOffer(ready, left);
  // Há vídeo (pronto ou carregando) e a tela inicial ainda carrega: o banner fica em shimmer.
  const pending =
    !busy &&
    !note &&
    homeLoading &&
    (videoUp || (loading && canOffer(true, left)));
  const offered = videoUp && !pending;
  // A oferta de início tem a vez no banner; o vídeo vai para o botão flutuante.
  const offerFirst = useStarterOfferUp();
  // O aviso do duelo por turnos tem a vez no banner, sempre (depois da oferta de início). Tomou o
  // lugar do aviso do Crie seu tema (14/12/2026): duelos trazem o jogador de volta.
  const duelFirst = !offerFirst;
  const { ref: bannerRef, fits } = useBannerFits(
    !offerFirst && !duelFirst && (offered || !!note || pending),
  );
  const onResult = (o: AdOutcome, coins: number) => {
    setNote(o.earned ? t.videoEarned(coins) : rewardedMessage(o, coins));
    if (o.earned) playSfx(sound, "buy");
  };
  const fab = offerFirst || duelFirst || fits === false;
  const {
    ref: fabRef,
    spot,
    style: fabStyle,
    drag,
    onClickCapture,
  } = useFabDrag(fab && (offered || !!note));
  // Botão flutuante do vídeo (quando o banner não cabe ou a oferta de início ocupa o lugar dele).
  const videoFab = (offered || !!note) && (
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
                src={`/art/loja/${hasVideos() ? "video-moedas" : "moedas"}.webp`}
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <span className="home-video-fab-coins" aria-hidden="true">
                {t.videoFab(REWARDED.coins)}
              </span>
            </>
          }
          onResult={onResult}
        />
      )}
    </motion.div>
  );
  // Oferta de início no ar, ou sem vídeo: o banner é o da oferta (pacotes de moedas).
  if (offerFirst || duelFirst || (!offered && !note && !pending))
    return (
      <>
        {duelFirst ? <DuelHomeBanner /> : <StarterOfferBanner />}
        {fab && !pending && videoFab}
      </>
    );
  return (
    <>
      <section
        ref={bannerRef}
        className={`home-video-card${fits ? "" : " measuring"}${pending ? " video-loading" : ""}`}
        aria-label={t.videoTitle}
        aria-hidden={fits ? undefined : true}
        aria-busy={pending || undefined}
      >
        {/* Arte gerada no ChatGPT (claquete com moedas; public/art/loja). */}
        <img
          className="home-video-art"
          src={`/art/loja/${hasVideos() ? "video-moedas" : "moedas"}.webp`}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
        <span className="home-card-text">
          <strong>{t.videoTitle}</strong>
          <small role={fits ? "status" : undefined}>
            {(fits && note) ||
              (hasVideos() ? t.videoSub : rewardedT.giftLeft(left))}
          </small>
        </span>
        {fits && offered ? (
          <RewardedButton
            place="home"
            coins={REWARDED.coins}
            label={hasVideos() ? t.videoWatch : rewardedT.giftTake}
            busyLabel="…"
            ariaLabel={rewardedT.watch(REWARDED.coins)}
            className="home-video-watch"
            icon={<Play size={20} fill="currentColor" aria-hidden="true" />}
            onResult={onResult}
          />
        ) : (
          // Só para medir o banner com o tamanho de verdade (o botão aparece quando ele cabe).
          <span className="home-video-watch" aria-hidden="true">
            <Play size={20} fill="currentColor" aria-hidden="true" />
            {hasVideos() ? t.videoWatch : rewardedT.giftTake}
          </span>
        )}
      </section>
      {fab && !pending && videoFab}
    </>
  );
}
