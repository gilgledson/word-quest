import "./polyfills";
import React, { Suspense, lazy } from "react";
import { PurchaseResume } from "./features/CoinPacks";
import { PremiumResume } from "./features/Premium";
import ReactDOM from "react-dom/client";
import {
  BrowserRouter,
  MemoryRouter,
  Navigate,
  Routes,
  Route,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { followLinks } from "./services/links";
import { isPortal } from "./services/platform";
import { portalGameplay, startPortalAds } from "./services/portalAds";
import {
  initPlaygama,
  playgamaGameReady,
  playgamaMatchStart,
} from "./services/playgama";
import {
  gamepixGameReady,
  gamepixMatchStart,
  initGamePix,
} from "./services/gamepix";
import { initY8, y8MatchStart } from "./services/y8";
import {
  initPlayKovo,
  playkovoGameplay,
  playkovoGameReady,
} from "./services/playkovo";
import { initMinijuegos, minijuegosMatchStart } from "./services/minijuegos";
import { PauseShield } from "./components/PauseShield";
import {
  crazyGameplay,
  crazyLoadingStart,
  crazyLoadingStop,
} from "./services/crazyGames";
import { followReminderTaps, syncReminders } from "./services/reminders";
import { followPushTaps } from "./services/push";
import { streakOf } from "./game/streak";
import { today } from "./data/catalog";
import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { KonstaProvider } from "konsta/react";
import "@fontsource/nunito/latin-400.css";
import "@fontsource/nunito/latin-600.css";
import "@fontsource/nunito/latin-700.css";
import "@fontsource/nunito/latin-800.css";
import { Layout } from "./components/Layout";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { StudioSplash } from "./components/StudioSplash";
import { Home, Casual, Daily, Profile } from "./features/pages";
import { Credits } from "./features/Credits";
import { DuelPushRoute } from "./features/DuelPushGate";
import { Shop } from "./features/Shop";
import { CasualSetup } from "./features/CasualSetup";
import { TemaIAPage } from "./features/TemaIAPage";
// A partida (motor, animações, confete) só é baixada ao abrir uma fase.
// O duelo ao vivo (salas e servidor) só é baixado por quem abre o modo online.
const OnlineLobby = lazy(() =>
  import("./features/OnlinePage").then((m) => ({ default: m.OnlineLobby })),
);
const OnlineMatch = lazy(() =>
  import("./features/OnlinePage").then((m) => ({
    default: m.OnlineMatchRoute,
  })),
);
const OnlineSetup = lazy(() =>
  import("./features/OnlinePage").then((m) => ({
    default: m.OnlineSetupRoute,
  })),
);
const OnlineSearch = lazy(() =>
  import("./features/OnlinePage").then((m) => ({
    default: m.OnlineSearchRoute,
  })),
);
const BookPage = lazy(() =>
  import("./features/book/Book").then((m) => ({ default: m.BookPage })),
);
const BookCollectionPage = lazy(() =>
  import("./features/book/Book").then((m) => ({
    default: m.BookCollectionPage,
  })),
);
const Tower = lazy(() =>
  import("./features/Tower").then((m) => ({ default: m.Tower })),
);
const PuzzlePage = lazy(() =>
  import("./features/PuzzlePage").then((m) => ({ default: m.PuzzlePage })),
);
// Construtor de Palavras: motor, bot e tela só são baixados por quem abre o modo.
const BuilderGame = lazy(() =>
  import("./features/builder/BuilderPage").then((m) => ({
    default: m.BuilderRoute,
  })),
);
const BuilderSetup = lazy(() =>
  import("./features/builder/BuilderSetup").then((m) => ({
    default: m.BuilderSetup,
  })),
);
function BuilderGameRoute() {
  const { pathname } = useLocation();
  return (
    <Suspense fallback={<div className="loading">{shellT.openingLevel}</div>}>
      <BuilderGame key={pathname} />
    </Suspense>
  );
}
const BuilderSearch = lazy(() =>
  import("./features/builder/OnlineBuilder").then((m) => ({
    default: m.BuilderSearch,
  })),
);
const BuilderOnline = lazy(() =>
  import("./features/builder/OnlineBuilder").then((m) => ({
    default: m.BuilderOnlineGame,
  })),
);
function BuilderLazy({ view }: { view: "search" | "online" }) {
  const { pathname, search } = useLocation();
  return (
    <Suspense fallback={<div className="loading">{shellT.openingLevel}</div>}>
      {view === "search" ? (
        <BuilderSearch key={pathname + search} />
      ) : (
        <BuilderOnline key={pathname} />
      )}
    </Suspense>
  );
}
function BuilderSetupRoute() {
  return (
    <Suspense fallback={<div className="loading">{shellT.openingLevel}</div>}>
      <BuilderSetup />
    </Suspense>
  );
}
import { usePlayer } from "./stores/player";
import { watchCoins } from "./services/coinFlow";
import { lang, setLang } from "./i18n";
import { startClarity } from "./services/clarity";
import { startPosthog } from "./services/analytics/posthog";
import { posthogHost } from "./services/analytics/posthogHost";
import { applyPlayerTags } from "./services/playerTags";
import { noteScreen, startExitTracking } from "./services/exitTracking";
import { reached } from "./game/funnel";
import { shellT } from "./i18n/screens";
import { refreshContent, startContent } from "./content/content";
import {
  bundleVersion,
  checkLiveUpdate,
  confirmBundle,
} from "./services/liveUpdate";
import { checkStoreUpdate } from "./services/storeUpdate";
import { initWebStage } from "./web/stage";
import "./app/styles.css";
import "./animations/animations.css";
// Depois das animações: refina a janela de resultado definida lá.
import "./app/styles/result.css";
import "./app/styles/result-sheet.css";
import "./app/styles/daily-rank.css";
import "./app/styles/daily-week.css";
import "./animations/mood.css";
import "./app/styles/builder.css";
import "./app/styles/ios.css";
import { unlockAudio } from "./services/sound";
import { keepScreenOn } from "./services/wakeLock";
import { resumeMusic } from "./services/music";
import { MusicController } from "./components/MusicController";
import { Toasts } from "./components/ResumeMatchToast";
import { PlayGamesSync } from "./features/PlayGamesCard";
import { AccountSync } from "./features/AccountCard";
import { LeaguePage, LeagueSync } from "./features/League";
import { DailyRankSync } from "./features/DailyRank";
import { maybeDailyRankDemo } from "./services/dailyRankDemo";
import { isIos } from "./services/ios";
import { PlayerProfilePage } from "./features/PlayerProfile";
import {
  installErrorReporting,
  trackAppReady,
  screenOf,
  trackLanguage,
  trackScreen,
} from "./services/telemetry";
// O primeiro toque em qualquer lugar libera o áudio (política de autoplay do navegador e do WebView).
for (const type of ["pointerdown", "touchend", "click", "keydown"])
  window.addEventListener(
    type,
    () => {
      unlockAudio();
      resumeMusic();
    },
    { once: false, passive: true },
  );
keepScreenOn();
/** Registra cada tela aberta na medição de uso (só no app Android). Não desenha nada. */
function ScreenTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    trackScreen(pathname);
    noteScreen(screenOf(pathname));
    // Portal (CrazyGames, GameDistribution): partida começou ou parou (só manda quando muda).
    crazyGameplay(screenOf(pathname).startsWith("partida_"));
    // GameDistribution/GameMonetize: anúncio ao entrar numa partida (o SDK controla o intervalo).
    portalGameplay(screenOf(pathname).startsWith("partida_"));
    // Playgama: anúncio ao entrar numa partida (pausa natural; o SDK decide a frequência).
    if (screenOf(pathname).startsWith("partida_")) playgamaMatchStart();
    // GamePix: início do jogo e, da segunda partida em diante, anúncio (pausa natural).
    if (screenOf(pathname).startsWith("partida_")) gamepixMatchStart();
    // Y8: da segunda partida em diante, anúncio (pausa natural; a Y8 controla o intervalo).
    if (screenOf(pathname).startsWith("partida_")) y8MatchStart();
    // PlayKovo: partida começou ou parou e, da segunda em diante, anúncio (pausa natural).
    playkovoGameplay(screenOf(pathname).startsWith("partida_"));
    // Minijuegos: da segunda partida em diante, anúncio entre partidas (se eles deram o adTagURL).
    if (screenOf(pathname).startsWith("partida_")) minijuegosMatchStart();
  }, [pathname]);
  return null;
}
function GameRoute() {
  const { pathname, search } = useLocation();
  return (
    <Suspense fallback={<div className="loading">{shellT.openingLevel}</div>}>
      <PuzzlePage key={pathname + search} />
    </Suspense>
  );
}
function OnlineRoute({
  match,
  setup,
  search,
}: {
  match?: boolean;
  setup?: boolean;
  search?: boolean;
}) {
  const { pathname } = useLocation();
  return (
    <Suspense fallback={<div className="loading">{shellT.openingDuel}</div>}>
      {search ? (
        <OnlineSearch />
      ) : setup ? (
        <OnlineSetup />
      ) : match ? (
        <OnlineMatch key={pathname} />
      ) : (
        <OnlineLobby />
      )}
    </Suspense>
  );
}
/** Uma tela que quebra não derruba as outras: o erro some quando o jogador navega. */
/** Links do site (convites) levam à tela certa: ao abrir o app, com ele aberto e após instalar. */
function LinkFollower() {
  const navigate = useNavigate();
  useEffect(() => followLinks((route) => navigate(route)), [navigate]);
  // Tocar no lembrete diário também abre o jogo na tela certa.
  useEffect(() => followReminderTaps((route) => navigate(route)), [navigate]);
  // E o aviso do duelo por turnos ("é sua vez") abre a partida.
  useEffect(() => followPushTaps((route) => navigate(route)), [navigate]);
  return null;
}
/** Lembretes do dia refeitos quando muda o que eles anunciam (recompensa, diário, opção). */
function ReminderSync() {
  const reminders = usePlayer((s) => s.player.reminders);
  const loginReward = usePlayer((s) => s.player.loginReward);
  const daily = usePlayer((s) => s.player.daily);
  const streak = usePlayer((s) => s.player.streak);
  useEffect(() => {
    const date = today();
    // A sequência do lembrete é a de dias jogados (🔥 do topo), a mesma que o jogador vê.
    const now = streakOf(streak, date);
    void syncReminders(
      {
        reminders,
        loginReward,
        daily,
        streak: now.count,
        streakDone: now.doneToday,
      },
      date,
    );
  }, [reminders, loginReward, daily, streak]);
  return null;
}
function Guarded({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}
/**
 * No portal CrazyGames o jogo roda numa subpasta do site deles, dentro de um iframe: a navegação fica
 * na memória (o endereço da página não muda, e recarregar volta para a tela inicial).
 */
const AppRouter = isPortal() ? MemoryRouter : BrowserRouter;

function App() {
  const { ready, hydrate, player } = usePlayer();
  useEffect(() => {
    // Portal (CrazyGames, GameDistribution): avisa o SDK que o jogo está preparando (para no `ready`).
    crazyLoadingStart();
    // GameDistribution/GameMonetize: o SDK carrega no início (a regra deles), antes do 1º anúncio.
    startPortalAds();
    // O conteúdo baixado (fases, rivais, mapas) entra antes do progresso e da primeira tela.
    void startContent()
      .then(hydrate)
      .then(() => import("./services/bookSync"))
      .then((m) => m.syncBook())
      .catch(() => {});
  }, [hydrate]);
  useEffect(() => {
    if (!ready) return;
    crazyLoadingStop();
    // Playgama: a primeira tela jogável está na tela (game_ready).
    playgamaGameReady();
    // GamePix: o portal tira a barra de carregamento dele.
    gamepixGameReady();
    // PlayKovo: fim do carregamento (o jogo está interativo).
    playkovoGameReady();
    // O app abriu e carregou o progresso: esta versão do pacote está boa (senão o plugin a desfaz).
    void confirmBundle();
    trackAppReady(bundleVersion());
    // Gravação de sessão (só no Android com o plugin): etiquetas para achar os novatos no painel.
    void startClarity({
      lang: lang(),
      bundle: bundleVersion(),
      novato: reached(usePlayer.getState().player, "first_duel_end")
        ? "nao"
        : "sim",
    });
    // Origem da instalação, faixas de progresso e o mesmo ID anônimo no GA4 e no Clarity.
    applyPlayerTags(usePlayer.getState().player);
    // Saídas do app e desistências de partida (app_hidden, match_abandon).
    startExitTracking();
    // PostHog: só com a coleta liberada (analytics/privacy.ts); o SDK chega depois, sem bloquear.
    void startPosthog(posthogHost());
    // D1: abriu o app no dia seguinte ao da instalação (d1_open).
    void import("./services/d1Open").then((m) => m.startD1Open());
    // Atribuição das campanhas: o Appodeal (e o AppsFlyer junto) liga logo na abertura do app.
    void import("./services/mediation").then((m) =>
      window.setTimeout(
        () => m.startMediationEarly("app_open"),
        m.APP_OPEN_START_DELAY_MS,
      ),
    );
    // Novidades do servidor (conteúdo e versão do app) ficam para a próxima abertura; a
    // conferência espera o app assentar.
    const t = window.setTimeout(() => {
      void refreshContent(usePlayer.getState().player);
      void checkLiveUpdate();
      void checkStoreUpdate();
    }, 4000);
    return () => window.clearTimeout(t);
  }, [ready]);
  const loading = (
    <div className="loading">
      <img className="loading-icon" src="/icon-192.png" alt="" />
      {shellT.preparing}
    </div>
  );
  return (
    <>
      <StudioSplash ready={ready} />
      {ready ? (
        <MotionConfig reducedMotion={player.animations ? "user" : "always"}>
          <AppRouter>
            <Toasts />
            <MusicController />
            <PlayGamesSync />
            <AccountSync />
            <LeagueSync />
            <DailyRankSync />
            <ScreenTracker />
            <LinkFollower />
            <ReminderSync />
            <PurchaseResume />
            <PremiumResume />
            <Guarded>
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<Home />} />
                  {/* O mapa das fases saiu (20/12/2026): o cartão do mundo leva direto à fase.
                      Links antigos (notificações, atalhos) caem na tela inicial. */}
                  <Route path="map/*" element={<Navigate to="/" replace />} />
                  <Route path="casual" element={<Casual />} />
                  <Route path="casual/nova" element={<CasualSetup />} />
                  <Route path="casual/tema" element={<TemaIAPage />} />
                  <Route path="daily" element={<Daily />} />
                  <Route path="profile" element={<Profile />} />
                  <Route path="credits" element={<Credits />} />
                  <Route path="loja" element={<Shop />} />
                  <Route path="liga" element={<LeaguePage />} />
                  <Route
                    path="torre"
                    element={
                      <Suspense fallback={<div className="loading" />}>
                        <Tower />
                      </Suspense>
                    }
                  />
                  <Route
                    path="livro"
                    element={
                      <Suspense fallback={<div className="loading" />}>
                        <BookPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="livro/:colecao"
                    element={
                      <Suspense fallback={<div className="loading" />}>
                        <BookCollectionPage />
                      </Suspense>
                    }
                  />
                  <Route path="jogador/:uid" element={<PlayerProfilePage />} />
                  <Route path="play/:id" element={<GameRoute />} />
                  <Route path="online" element={<OnlineRoute />} />
                  <Route path="online/nova" element={<OnlineRoute setup />} />
                  <Route
                    path="online/procurar"
                    element={<OnlineRoute search />}
                  />
                  <Route path="online/:code" element={<OnlineRoute match />} />
                  <Route path="construtor" element={<BuilderSetupRoute />} />
                  <Route
                    path="construtor/online/buscar"
                    element={
                      <DuelPushRoute from="construtor" bot="/construtor">
                        <BuilderLazy view="search" />
                      </DuelPushRoute>
                    }
                  />
                  <Route
                    path="construtor/online/:code"
                    element={<BuilderLazy view="online" />}
                  />
                  <Route
                    path="construtor/:key"
                    element={<BuilderGameRoute />}
                  />
                  <Route path="*" element={<Home />} />
                </Route>
              </Routes>
            </Guarded>
          </AppRouter>
        </MotionConfig>
      ) : (
        loading
      )}
    </>
  );
}
// O idioma da sessão vale desde a primeira tela (e o `<html lang>` acompanha).
setLang(lang());
installErrorReporting();
// PostHog: se a abertura travar ou quebrar antes do app_ready, liga mesmo assim aos 15 s (mesma
// decisão de privacidade), para os erros da abertura não ficarem só na fila em memória.
window.setTimeout(() => void startPosthog(posthogHost()), 15_000);
trackLanguage();
// Economia: cada ganho e gasto de moedas, com a origem, e a faixa do saldo (services/coinFlow).
watchCoins(usePlayer);
if (import.meta.env.DEV) maybeDailyRankDemo();
// Web deitada: palco 800×450 ampliado (antes do primeiro desenho).
const stageReady = initWebStage();
// GamePix: pausa/som e idioma do portal antes do primeiro desenho.
initGamePix();
// Y8: pausa por foco/aba, idioma do site e o SDK (quando ele carregar).
initY8();
// PlayKovo: pausa/som e o SDK (o script vem antes do jogo, no <head>).
initPlayKovo();
// Minijuegos: idioma do site (mp_locale) e a API deles (quando ficar pronta).
initMinijuegos();
// Estilos só do iPhone (app/styles/ios.css).
if (isIos()) document.documentElement.classList.add("ios-app");
// Playgama: o SDK inicializa antes do primeiro desenho (idioma, som e o progresso salvo nele).
void Promise.all([initPlaygama(), stageReady]).finally(() =>
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      {/* Konsta UI no estilo iOS (abas em pílula) e sempre claro; a classe k-ios fica no <html>. */}
      <KonstaProvider theme="ios" dark={false}>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
        <PauseShield />
      </KonstaProvider>
    </React.StrictMode>,
  ),
);
