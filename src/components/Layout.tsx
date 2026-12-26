import { useState } from "react";
import { PrivacyNotice } from "./PrivacyNotice";
import { Link, Outlet, useLocation } from "react-router-dom";
import { BOARD_SCENERY, boardInPlay } from "../game/boards";
import { adventureWorld } from "../data/catalog";
import { isPlayPath } from "../game/routes";
import { Scenery } from "./Scenery";
import { ResumeMatchToast } from "./ResumeMatchToast";
import { MatchesWatcher, useMatchItems } from "../features/myMatches";
import { rivalProfile } from "../game/online";
import { onlineText as onlineT } from "../i18n/online";
import {
  endOnlineMatch,
  useActiveOnlineCheck,
} from "../features/onlineCleanup";
import { WebAppBar } from "./WebAppBar";
import { BottomTabBar } from "./ui/bottom-tab-bar";
import { InboxWatcher } from "../features/inbox";
import { NotificationsButton } from "../features/Notifications";
import {
  Compass,
  Shapes,
  CalendarDays,
  Store,
  UserRound,
  Settings,
  ArrowLeft,
  Volume2,
  VolumeX,
  Plus,
  RotateCcw,
} from "lucide-react";
import { motion } from "motion/react";
import { usePlayer } from "../stores/player";
import { useMatchRestart } from "../stores/matchRestart";
import { track } from "../services/telemetry";
import { RestartDialog } from "./RestartDialog";
import { MatchSettingsDialog } from "./MatchSettingsDialog";
import { MT } from "../i18n/match";
import { CoinIcon } from "./CoinIcon";
import { claimableCount } from "../game/achievements";
import { shellT as t } from "../i18n/screens";
import { logoSrc } from "../i18n";
import { CoinPacksHost, openCoinPacks, usePacks } from "../features/CoinPacks";
import { StreakButton, StreakHost } from "../features/Streak";
import { TemaIABanner } from "../features/TemaIAPage";
import { OpponentAvatar } from "./OpponentAvatar";
import { PremiumHost } from "../features/Premium";
import { useKeyboardOpen } from "./useKeyboardOpen";
import { useCompactWeb, useSideNavWeb, useWideWeb } from "../hooks/useWideWeb";
import { PlayerChip, SideNav } from "./SideNav";
export function Wallet() {
  const p = usePlayer((s) => s.player);
  // Com os pacotes de moedas à venda, o "+" abre os pacotes (que têm o atalho para a loja).
  const packs = usePacks().length > 0;
  return (
    // Só as moedas: as estrelas saíram do topo para sobrar espaço para o logo (elas continuam no
    // Perfil e no mapa).
    <div className="wallet">
      <StreakButton />
      <span className="wallet-coins">
        <CoinIcon />
        {p.coins}
        {packs ? (
          <button
            type="button"
            className="wallet-shop"
            aria-label={t.walletPacks(p.coins)}
            onClick={() => openCoinPacks("topo")}
          >
            <Plus aria-hidden="true" />
          </button>
        ) : (
          <Link
            className="wallet-shop"
            to="/loja"
            aria-label={t.walletShop(p.coins)}
          >
            <Plus aria-hidden="true" />
          </Link>
        )}
      </span>
    </div>
  );
}
/** Liga e desliga a música de fundo; fica no topo das telas fora da partida. */
export function MusicButton() {
  const music = usePlayer((s) => s.player.music);
  const update = usePlayer((s) => s.update);
  return (
    <button
      className="music-button"
      aria-label={music ? t.musicOff : t.musicOn}
      aria-pressed={music}
      onClick={() => update((p) => ({ ...p, music: !p.music }))}
    >
      {music ? <Volume2 /> : <VolumeX />}
    </button>
  );
}
/** Barra de baixo (Uxelith Bottom Tab Bar): os links usam o roteador do app, não um <a> comum. */
function RouterLink({
  href,
  ...rest
}: { href: string } & Omit<Parameters<typeof Link>[0], "to">) {
  return <Link to={href} {...rest} />;
}
const NAV_TABS = ["/casual", "/daily", "/loja", "/profile"];
/** Aba acesa pelo endereço; fora das cinco (Liga, Duelo, Créditos…) nenhuma fica acesa. */
const navTab = (path: string) =>
  path === "/" ? "/" : (NAV_TABS.find((tab) => path.startsWith(tab)) ?? "");
/** Tocar de novo na aba atual volta a página (ou a parte que rola) para o topo. */
function scrollPageToTop() {
  document
    .querySelectorAll(".app > main, .page-scroll")
    .forEach((el) => el.scrollTo({ top: 0, behavior: "smooth" }));
}

export function Layout() {
  // Teclado aberto esconde a barra de baixo (ela subia junto e cobria o campo e o botão).
  useKeyboardOpen();
  const error = usePlayer((s) => s.error);
  const { pathname } = useLocation();
  const enabled = usePlayer((s) => s.player.animations);
  const toClaim = usePlayer((s) => claimableCount(s.player));
  // Duelo ao vivo que ficou para trás (saiu sem querer): um atalho em todas as telas.
  const activeOnline = usePlayer((s) => s.player.activeOnline);
  // Sala que sumiu, acabou ou ficou parada: o aviso sai sozinho.
  useActiveOnlineCheck(
    activeOnline,
    !!activeOnline && pathname === `/online/${activeOnline}`,
  );
  // Duelo por turnos em que é a vez do jogador: "Sua vez!" com atalho, fora das telas do duelo
  // (lá a lista "Minhas partidas" já mostra, e o aviso cobriria a sala e a procura).
  const turns = useMatchItems();
  const myTurn = pathname.startsWith("/online")
    ? undefined
    : turns.find((m) => m.state === "yourTurn");
  // Cenário do tabuleiro da partida (game/boards): o comprado ou, nas fases da Aventura, o do mundo.
  const world = adventureWorld(/^\/play\/([^/]+)$/.exec(pathname)?.[1]);
  const themeScenery = usePlayer((s) => {
    const b = boardInPlay(s.player, world);
    return b ? BOARD_SCENERY[b] : undefined;
  });
  const restart = useMatchRestart((r) => r.restart);
  const [asking, setAsking] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const home = pathname === "/";
  const playing = isPlayPath(pathname);
  const map = pathname.startsWith("/map");
  const secondary = !home && !playing && !map;
  // Web em tela larga: menu lateral no lugar da barra de baixo (fora da partida e do mapa, que
  // seguem ocupando a tela toda).
  const wide = useWideWeb();
  // Menu lateral também no "largo compacto" (web deitada baixa, 800×450…907×510).
  const sideNavWeb = useSideNavWeb();
  const sideNav = sideNavWeb && !playing && !map;
  // Partida na web deitada baixa (800×450…907×510): o layout de celular deitado com ajustes
  // (wide.css, `.app-compact-play`) para o tabuleiro caber e a coluna da direita não ficar vazia.
  const compactPlay = useCompactWeb() && playing;
  return (
    <div
      className={`app ${home ? "app-home" : ""} ${playing ? "app-playing" : ""} ${map ? "app-map" : ""} ${secondary ? "app-secondary" : ""} ${wide ? "app-wide" : ""} ${sideNav ? "app-sidenav" : ""} ${compactPlay ? "app-compact-play" : ""}`}
    >
      {(home || playing || secondary || sideNav) && (
        <div className="home-landscape" aria-hidden="true">
          <Scenery src={playing ? themeScenery : undefined} />
        </div>
      )}
      <header>
        <Link className="brand" to="/">
          <span className="game-art art-book" aria-hidden="true" />
          <img
            className="brand-wordmark"
            src={logoSrc()}
            alt={t.logoAlt}
            width="210"
            height="70"
          />
        </Link>
        {map && (
          <Link className="map-back" to="/" aria-label={t.backToMenu}>
            <ArrowLeft />
          </Link>
        )}
        <Wallet />
        {!playing && <MusicButton />}
        {!playing && <NotificationsButton />}
        {(sideNav || (wide && playing)) && <PlayerChip />}
        {playing && restart && (
          <button
            className="settings-button restart-match"
            aria-label={MT.restartMatch}
            disabled={restart.disabled}
            onClick={() => setAsking(true)}
          >
            <RotateCcw />
          </button>
        )}
        {playing && (
          <button
            className="settings-button"
            aria-label={t.settings}
            onClick={() => {
              track("match_settings_open");
              setSettingsOpen(true);
            }}
          >
            <Settings />
          </button>
        )}
      </header>
      {settingsOpen && (
        <MatchSettingsDialog onClose={() => setSettingsOpen(false)} />
      )}
      {asking && restart && (
        <RestartDialog
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            restart.onRestart();
          }}
        />
      )}
      <MatchesWatcher />
      <InboxWatcher />
      <TemaIABanner
        hidden={playing || map || pathname.startsWith("/casual/tema")}
      />
      <ResumeMatchToast
        code={activeOnline}
        visible={!playing && !map}
        onEnd={endOnlineMatch}
      />
      <ResumeMatchToast
        id="sua-vez"
        code={myTurn?.code}
        visible={!playing && !map}
        title={onlineT.yourTurn}
        detail={onlineT.yourTurnVs(rivalProfile(myTurn?.rival).name)}
        action={onlineT.play}
        variant="turn"
        art={
          <>
            <OpponentAvatar
              opponent={rivalProfile(myTurn?.rival)}
              size={52}
              mood="happy"
            />
            <i className="resume-toast-badge">!</i>
          </>
        }
      />
      {/* Só na tela inicial (nas outras cobriria o título); o aviso de partida em andamento ocupa
          o mesmo lugar, então um de cada vez. */}
      <WebAppBar visible={home && !activeOnline && !myTurn} />
      <PrivacyNotice visible={home && !activeOnline && !myTurn} />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <motion.main
        key={pathname}
        // Transição curta entre telas; no mapa em tela cheia não há movimento (evita deslocar o cenário).
        initial={enabled && !map ? { opacity: 0, y: 8 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
      >
        <Outlet />
        <CoinPacksHost />
        <PremiumHost />
      </motion.main>
      <StreakHost />
      {sideNav && <SideNav />}
      {!playing && !map && !sideNav && (
        <>
          <footer>
            <span>{t.footer1}</span>
            <span>{t.footer2}</span>
          </footer>
          <BottomTabBar
            className="game-tabbar"
            look="floating"
            indicator="pill"
            label={t.mainNav}
            linkComponent={RouterLink}
            value={navTab(pathname)}
            onReselect={scrollPageToTop}
            items={[
              {
                value: "/",
                href: "/",
                label: t.navAdventure,
                icon: <Compass />,
              },
              {
                value: "/casual",
                href: "/casual",
                label: t.navCasual,
                icon: <Shapes />,
              },
              {
                value: "/daily",
                href: "/daily",
                label: t.navDaily,
                icon: <CalendarDays />,
              },
              {
                value: "/loja",
                href: "/loja",
                label: t.navShop,
                icon: <Store />,
              },
              {
                value: "/profile",
                href: "/profile",
                label: t.navProfile,
                icon: <UserRound />,
                badge: toClaim > 0 ? toClaim : undefined,
                badgeLabel: t.toClaim(toClaim),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
