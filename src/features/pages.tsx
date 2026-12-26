import { BT } from "../i18n/builder";
import { BookProfileCard } from "./book/BookEntry";
import { CLARITY_MASK } from "../services/clarity";
import { GameTabs } from "../components/GameTabs";
import { coinSource } from "../services/coinFlow";
import { FriendsPanel } from "./Friends";
import { useInbox } from "./inbox";
import { playerT } from "../i18n/player";
import { useEffect, useState } from "react";
import { FramedAvatar } from "../components/FrameArt";
import { currentFrame } from "../game/frames";
import { isPlus } from "../game/premium";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Sparkles,
  Volume2,
  Activity,
  Lightbulb,
  Hand,
  Timer,
  BellRing,
  Contrast,
  PawPrint,
  Utensils,
  Trees,
  Armchair,
  Shapes,
  Music,
  Vibrate,
  Trophy,
  Award,
  Pencil,
  Swords,
  Play,
  Star,
  ThumbsUp,
  BriefcaseBusiness,
  HeartPulse,
  Backpack,
  Languages,
  MessageCircleHeart,
  WandSparkles,
  ChevronLeft,
  ChevronRight,
  CircleQuestionMark,
} from "lucide-react";
import { howtoText } from "../i18n/howto";
import { HowToPlay } from "./HowToPlay";
import { temaIAT } from "../i18n/temaIA";
import { temaIAAvailable } from "../services/temaIA";
import {
  achievementStatus,
  claimAchievement,
  claimableCount,
  type AchievementStatus,
} from "../game/achievements";
import { CoinIcon } from "../components/CoinIcon";
import { usePlayer } from "../stores/player";
import {
  dailyPuzzle,
  levels,
  today,
  casualThemes,
  type CasualTheme,
  themeArt,
  themeColors,
} from "../data/catalog";
import { OPPONENT_LEVELS, OPPONENT_STYLES } from "../game/opponent";
import { economy, PuzzleEngine } from "../game/crossword-engine";
import {
  currentStreak,
  dailyFinished,
  dailyShareText,
} from "../game/dailyShare";
import { ShareResultButton } from "../components/ShareResultButton";
import type { Player } from "../services/repository";
import { OPPONENTS, opponentFor } from "../game/opponents";
import { avatarOf, pickableAvatars } from "../game/avatars";
import { DailyRewardFlow } from "./DailyReward";
import { DailyWeek } from "./DailyWeek";
import { SeasonGiftFlow } from "./Gifts";
import { FeedbackDialog, FeedbackFlow } from "./Feedback";
import { feedbackAvailable } from "../services/feedback";
import {
  askReminderPermission,
  remindersSupported,
} from "../services/reminders";
import { OpponentAvatar } from "../components/OpponentAvatar";
import { AssetImage } from "../components/AssetImage";
import { Deck } from "../components/Deck";
import { playSfx } from "../services/sound";
import { buzz } from "../services/haptics";
import { PlayGamesCard } from "./PlayGamesCard";
import { AccountCard, AccountWelcome } from "./AccountCard";
import { DuelCard } from "./DuelCard";
import { MT } from "../i18n/match";
import { track } from "../services/telemetry";
import { LeagueHomeCard, LeagueResultFlow } from "./League";
import { DailyRankCard, DailyRankResultFlow } from "./DailyRank";
import { WorldCard } from "./WorldCard";
import { BuilderPromo } from "./builder/BuilderPromo";
import { HomeVideo } from "./HomeCards";
import { FirstHome, newcomer, ONLINE_PRIMARY_WINS } from "./FirstHome";
import { WideHome } from "./WideHome";
import { useCompactWeb, useSideNavWeb } from "../hooks/useWideWeb";
import { UpdateCard, UpdateRewardFlow } from "./UpdateNudge";
import { PlusOpenFlow } from "./Premium";
import { onlineAvailable } from "../services/online";
import { appVersion } from "../services/liveUpdate";
import { canRateInStore, openStoreRating } from "../services/review";
import { changeLang, choosableLangs, htmlLang, lang, type Lang } from "../i18n";
import { casualT, dailyT, feedbackT, homeT, profileT } from "../i18n/screens";
import { reportAssistant } from "./puzzle/AssistantToggle";
export function Home() {
  const wins = usePlayer(
    (s) => levels.filter((l) => s.player.stars[l.id]).length,
  );
  // Quem ainda não venceu nada vê só o convite para a primeira fase.
  const first = usePlayer((s) => newcomer(s.player));
  const onlineFirst = wins >= ONLINE_PRIMARY_WINS;
  // Web em tela larga: os mesmos cartões arrumados em painéis (features/WideHome).
  const wide = useSideNavWeb();
  if (first) return <FirstHome />;
  return (
    <>
      {/* O título fica só para leitores de tela: a arte do mundo já abre a tela. */}
      <h1 className="sr-only">{wins ? homeT.titleGoing : homeT.titleStart}</h1>
      {/* Versão da loja antiga (sem Appodeal): convite para atualizar, com prêmio. */}
      <UpdateCard />
      {/* Web: convite (não obrigatório) para salvar o progresso numa conta Google. */}
      <AccountWelcome />
      {wide ? (
        <WideHome />
      ) : (
        <>
          {/* Um botão principal por vez: até a 3ª fase vencida, a Aventura (o tutorial está na fase 1
          e o teste da PlaytestCloud de 24/12/2026 mostrou o novato caindo no duelo online cedo
          demais); depois, o duelo online, que é o que o jogo quer popularizar. */}
          {!onlineFirst && <WorldCard primary />}
          {onlineAvailable() && <DuelCard primary={onlineFirst} />}
          {onlineAvailable() && <LeagueHomeCard />}
          {onlineFirst && <WorldCard />}
        </>
      )}
      {/* Vídeo premiado: banner abaixo do mundo quando cabe; senão, botão flutuante. */}
      <HomeVideo />
      <DailyRewardFlow />
      <UpdateRewardFlow />
      <LeagueResultFlow />
      <DailyRankResultFlow home />
      <SeasonGiftFlow />
      <FeedbackFlow />
      <PlusOpenFlow />
    </>
  );
}
const THEME_ICONS: Record<string, typeof Shapes> = {
  animais: PawPrint,
  comida: Utensils,
  natureza: Trees,
  casa: Armchair,
  animes: Swords,
  esportes: Trophy,
  profissoes: BriefcaseBusiness,
  corpo: HeartPulse,
  escola: Backpack,
};
/** Modo casual: escolha um tema e jogue um duelo numa grade com palavras dele. */
export function Casual() {
  const p = usePlayer((s) => s.player);
  const navigate = useNavigate();
  // As partidas do casual têm oponente sorteado (nível variável): vale qualquer sessão da grade.
  const keysOf = (id: string) =>
    Object.keys(p.sessions).filter((k) => k.startsWith(`vs:${id}:`));
  const done = (id: string) => keysOf(id).some((k) => p.sessions[k].claimed);
  // "Jogar" abre a configuração da partida (tamanho do tabuleiro e tempo por jogada).
  const play = (theme: CasualTheme) =>
    navigate(`/casual/nova?tema=${theme.id}`);
  // Web em tela larga: os temas numa grade (o carrossel é do celular).
  const wide = useSideNavWeb();
  // Largo compacto: 4 temas por página, com setas, para caber sem rolar.
  const compact = useCompactWeb();
  const [themePage, setThemePage] = useState(0);
  const themeAt = Math.min(themePage, Math.ceil(casualThemes.length / 4) - 1);
  const themeBody = (t: CasualTheme) => {
    const Icon = THEME_ICONS[t.id] ?? Shapes;
    const finished = t.puzzles.filter((g) => done(g.id)).length;
    return (
      <>
        <AssetImage
          className="theme-art"
          src={themeArt(t)}
          alt=""
          width={512}
          height={512}
          draggable={false}
        />
        <span className="theme-icon" aria-hidden="true">
          <Icon size={30} />
        </span>
        <strong>{t.nome}</strong>
        <small>{casualT.won(finished, t.puzzles.length)}</small>
        <span
          className="theme-progress"
          role="progressbar"
          aria-label={casualT.progress(t.nome)}
          aria-valuenow={finished}
          aria-valuemin={0}
          aria-valuemax={t.puzzles.length}
        >
          <i style={{ width: `${(finished / t.puzzles.length) * 100}%` }} />
        </span>
        <button
          type="button"
          className="button primary theme-play"
          aria-label={casualT.playTheme(t.nome)}
          onClick={() => play(t)}
        >
          {casualT.play}{" "}
          <Play size={18} fill="currentColor" aria-hidden="true" />
        </button>
      </>
    );
  };
  return (
    <>
      <div className="page-heading">
        <span className="eyebrow">{casualT.eyebrow}</span>
        <h1>{casualT.title}</h1>
        <p>{casualT.sub}</p>
      </div>
      {temaIAAvailable() && (
        <Link className="tema-ia-entry" to="/casual/tema">
          <span className="tema-ia-entry-icon" aria-hidden="true">
            <WandSparkles size={26} />
          </span>
          <span>
            <b>{temaIAT.entry}</b>
            <small>{temaIAT.entrySub}</small>
          </span>
          <ArrowRight size={20} aria-hidden="true" />
        </Link>
      )}
      {wide ? (
        <>
          <ul className="theme-grid" aria-label={casualT.themes}>
            {(compact
              ? casualThemes.slice(themeAt * 4, themeAt * 4 + 4)
              : casualThemes
            ).map((t) => (
              <li
                key={t.id}
                className="theme-card"
                data-theme={t.id}
                style={themeColors(t)}
              >
                {themeBody(t)}
              </li>
            ))}
          </ul>
          {compact && (
            <ListPager
              at={themeAt}
              pages={Math.ceil(casualThemes.length / 4)}
              label={casualT.themes}
              onChange={setThemePage}
            />
          )}
        </>
      ) : (
        <Deck
          className="theme-deck"
          label={casualT.themes}
          items={casualThemes}
          keyOf={(t) => t.id}
          cardProps={(t) => ({
            className: "theme-card",
            "data-theme": t.id,
            style: themeColors(t),
          })}
          render={themeBody}
        />
      )}
      <div className="casual-extras">
        <BuilderPromo place="casual" />
        {onlineAvailable() && (
          <Link className="online-entry" to="/online">
            {wide && (
              <span className="online-entry-faces" aria-hidden="true">
                <img src="/art/opponents/jogador-happy.webp" alt="" />
                <img src="/art/opponents/latina-happy.webp" alt="" />
              </span>
            )}
            <Swords size={22} aria-hidden="true" />
            <b>{casualT.playFriend}</b>
            {/* No largo, um botão como o "Abrir" do Construtor, para os dois cartões iguais. */}
            {wide && (
              <span className="online-entry-cta" aria-hidden="true">
                {BT.promoOpen}
              </span>
            )}
          </Link>
        )}
      </div>
    </>
  );
}
export function Daily() {
  const date = today();
  const p = usePlayer((s) => s.player);
  // Sequência: dias seguidos vencidos até hoje (ou até ontem, se hoje ainda não foi vencido).
  const streak = currentStreak(p.daily, date);
  const shareResult = dailyResultText(p, date, streak);
  // Uma chance por dia: depois da partida (vencida ou não) o botão só revisita a grade.
  const played = p.daily.includes(date) || dailyFinished(p.sessions, date);
  // Web em tela larga: arte, título e os números da sequência no cartão da semana.
  const wide = useSideNavWeb();
  return (
    <>
      {/* Sem o topo grande: a semana e o ranking já abrem a tela. */}
      <h1 className="sr-only">{dailyT.title}</h1>
      <section className="calendar-card daily-first">
        {wide && (
          <div className="daily-wide-head" aria-hidden="true">
            <img src="/art/conquistas/diario-7.webp" alt="" draggable={false} />
            <strong>{dailyT.title}</strong>
          </div>
        )}
        <DailyWeek date={date} won={p.daily} />
        {shareResult ? (
          <div className="daily-actions">
            <ShareResultButton text={shareResult} className="button primary" />
            <Link className="button result-ghost" to="/play/daily">
              {dailyT.revisit} <ArrowRight size={18} />
            </Link>
          </div>
        ) : (
          <Link className="button primary" to="/play/daily">
            {played ? dailyT.revisit : dailyT.playToday}{" "}
            {/* Só a vitória conta no diário (uma vez por dia): o selo diz quanto rende. */}
            {!played && (
              <span className="week-prize" title={dailyT.prize(economy.daily)}>
                <CoinIcon size={14} />+{economy.daily}
                <span className="sr-only"> {dailyT.prize(economy.daily)}</span>
              </span>
            )}
            <ArrowRight size={18} />
          </Link>
        )}
      </section>
      {wide && (
        <section className="daily-wide-stats" aria-label={dailyT.title}>
          <span>
            <b>{streak}</b> {dailyT.streak(streak).replace(/^\d+\s*/, "")}
          </span>
          <span>
            <b>{p.daily.length}</b>{" "}
            {dailyT.completed(p.daily.length).replace(/^\d+\s*/, "")}
          </span>
        </section>
      )}
      <DailyRankCard date={date} />
      <DailyRankResultFlow />
    </>
  );
}
/** Texto para compartilhar o desafio de hoje, se ele já terminou (vencido ou não). */
function dailyResultText(p: Player, date: string, streak: number) {
  const puzzle = dailyPuzzle(date);
  const rival = opponentFor({
    puzzleId: puzzle.id,
    number: puzzle.number,
    mode: "daily",
    date,
  });
  const session = p.sessions[`daily:${date}:${rival.level}`];
  if (!session || !new PuzzleEngine(puzzle).complete(session)) return undefined;
  return dailyShareText({
    date,
    session,
    rival: rival.name,
    streak,
  });
}
type ProfileTab = "resumo" | "conquistas" | "rivais" | "amigos" | "ajustes";
const PROFILE_TABS: ProfileTab[] = [
  "resumo",
  "conquistas",
  "rivais",
  "amigos",
  "ajustes",
];
/**
 * Perfil: quem é o jogador no topo (avatar, nome e um resumo de uma linha) e o resto em abas, uma
 * seção por vez. O avatar e o nome são editados numa janela própria, aberta pelo botão do avatar.
 */
export function Profile() {
  const p = usePlayer((s) => s.player);
  // `?aba=amigos` (o "Ver amigos" das notificações e o toque no aviso) abre direto na aba.
  const [search] = useSearchParams();
  const [tab, setTab] = useState<ProfileTab>(() => {
    const asked = search.get("aba") as ProfileTab | null;
    return asked && PROFILE_TABS.includes(asked) ? asked : "resumo";
  });
  const [editing, setEditing] = useState(false);
  const ready = claimableCount(p);
  const friendRequests = useInbox((s) => s.requests.length);
  const stars = Object.values(p.stars).reduce((a, b) => a + b, 0);
  const wide = useSideNavWeb();
  // Largo compacto (web deitada baixa): o Resumo mostra 2 conquistas para caber sem rolar.
  const compact = useCompactWeb();
  const summary = (
    <>
      <BookProfileCard />
      <AccountCard />
      <PlayGamesCard />
      <ProfileStats />
    </>
  );
  return (
    <>
      <section className="profile-header" aria-label={profileT.you}>
        <button
          type="button"
          className={`profile-avatar ${currentFrame(p) ? "framed" : ""}`}
          aria-label={profileT.editAvatar}
          onClick={() => setEditing(true)}
        >
          {/* Com moldura, o rosto encolhe para rosto + moldura caberem no círculo. */}
          <FramedAvatar
            opponent={avatarOf(p.avatar)}
            size={currentFrame(p) ? 46 : 84}
            frame={currentFrame(p)}
            plus={isPlus(p)}
          />
          <span className="profile-avatar-edit" aria-hidden="true">
            <Pencil size={15} />
          </span>
        </button>
        <div className="profile-who">
          <span className="eyebrow">{profileT.eyebrow}</span>
          <h1 {...CLARITY_MASK}>{p.name.trim() || profileT.defaultName}</h1>
          <p>
            {profileT.summary(
              Object.keys(p.stars).length,
              levels.length,
              stars,
              p.coins,
            )}
          </p>
        </div>
      </section>
      <GameTabs
        className="game-tabs-many"
        ariaLabel={profileT.tabList}
        panelId="profile-panel"
        idPrefix="profile-tab"
        value={tab}
        onChange={setTab}
        tabs={PROFILE_TABS.map((id) => ({
          id,
          label: profileT.tabs[id],
          ...(id === "amigos" && {
            badge: friendRequests,
            badgeLabel: `${playerT.requestsTitle}: ${friendRequests}`,
          }),
          ...(id === "conquistas" && {
            badge: ready,
            badgeLabel: profileT.ready(ready),
          }),
        }))}
      />
      {/* Web em tela larga: o resumo (Livro, conta e progresso) fica sempre à esquerda; a aba
          aberta vai num cartão à direita (no Resumo, a prévia das conquistas). */}
      {wide && <div className="profile-left">{summary}</div>}
      <div
        className={`profile-panel page-scroll profile-panel-${tab}`}
        role="tabpanel"
        id="profile-panel"
        aria-label={profileT.tabPanel(profileT.tabs[tab])}
      >
        {wide && (
          <h2 className="profile-panel-title">
            {profileT.tabs[tab === "resumo" ? "conquistas" : tab]}
          </h2>
        )}
        {tab === "resumo" &&
          (wide ? (
            <Achievements wide limit={compact ? 2 : 3} paged={compact} />
          ) : (
            summary
          ))}
        {tab === "conquistas" && <Achievements wide={wide} />}
        {tab === "rivais" && <ProfileRivals />}
        {tab === "amigos" && <FriendsPanel />}
        {tab === "ajustes" && <ProfileSettings />}
      </div>
      {editing && <EditProfileDialog onClose={() => setEditing(false)} />}
    </>
  );
}
/** Janela de edição do jogador: avatar e nome. As escolhas valem na hora. */
function EditProfileDialog({ onClose }: { onClose: () => void }) {
  const { player: p, update } = usePlayer();
  return (
    <div
      className="swap-backdrop"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="swap-dialog profile-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={profileT.editTitle}
      >
        <h2>{profileT.editTitle}</h2>
        <span className="profile-dialog-label">{profileT.yourAvatar}</span>
        <ul className="avatar-picker" aria-label={profileT.avatars}>
          {pickableAvatars(p).map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className={a.id === p.avatar ? "selected" : ""}
                aria-pressed={a.id === avatarOf(p.avatar).id}
                aria-label={a.name}
                onClick={() => update((s) => ({ ...s, avatar: a.id }))}
              >
                <OpponentAvatar opponent={a} size={52} />
                <small>{a.name}</small>
              </button>
            </li>
          ))}
        </ul>
        <label className="profile-dialog-name">
          {profileT.nameLabel}
          <input
            {...CLARITY_MASK}
            value={p.name}
            maxLength={30}
            onChange={(e) => update((s) => ({ ...s, name: e.target.value }))}
          />
        </label>
        <div className="swap-actions">
          <button className="primary" autoFocus onClick={onClose}>
            {profileT.done}
          </button>
        </div>
      </div>
    </div>
  );
}
/** Aba Rivais: o elenco de personagens que o jogador enfrenta, um card por vez. */
function ProfileRivals() {
  return (
    <Deck
      className="rival-deck"
      label={profileT.rivals}
      items={OPPONENTS}
      keyOf={(o) => o.id}
      cardProps={(o) => ({ className: o.boss ? "rival boss" : "rival" })}
      render={(o) => (
        <>
          <span className="rival-portrait">
            <OpponentAvatar opponent={o} size={150} />
          </span>
          <strong>{o.name}</strong>
          <small className="rival-level">
            <Star size={14} fill="currentColor" aria-hidden="true" />
            {o.boss ? profileT.bossPrefix : ""}
            {OPPONENT_LEVELS[o.level].label} · {OPPONENT_STYLES[o.style].label}
          </small>
          <em>“{o.tagline}”</em>
        </>
      )}
    />
  );
}
/** Aba Ajustes: som, vibração, animações, contraste, relógio, tutorial e créditos. */
function ProfileSettings() {
  const { player: p, update } = usePlayer();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [howtoOpen, setHowtoOpen] = useState(false);
  return (
    <section className="profile-card" aria-label={profileT.settings}>
      <LanguageSetting />
      <label className="toggle">
        <span>
          <Volume2 />
          {profileT.sound}
        </span>
        <input
          type="checkbox"
          checked={p.sound}
          onChange={(e) =>
            update((s) => ({
              ...s,
              sound: e.target.checked,
              soundChosen: true,
            }))
          }
        />
      </label>
      <label className="toggle">
        <span>
          <Music />
          {profileT.music}
        </span>
        <input
          type="checkbox"
          checked={p.music}
          onChange={(e) => update((s) => ({ ...s, music: e.target.checked }))}
        />
      </label>
      <label className="toggle">
        <span>
          <Vibrate />
          {profileT.vibration}
        </span>
        <input
          type="checkbox"
          checked={p.vibration}
          onChange={(e) => {
            update((s) => ({ ...s, vibration: e.target.checked }));
            if (e.target.checked) buzz(true, "correct");
          }}
        />
      </label>
      <label className="toggle">
        <span>
          <Activity />
          {profileT.animations}
        </span>
        <input
          type="checkbox"
          checked={p.animations}
          onChange={(e) =>
            update((s) => ({ ...s, animations: e.target.checked }))
          }
        />
      </label>
      <label className="toggle">
        <span>
          <Lightbulb />
          <span className="toggle-text">
            {profileT.assistAuto}
            <small>{profileT.assistAutoHint}</small>
          </span>
        </span>
        <input
          type="checkbox"
          checked={p.assistAuto !== false}
          onChange={(e) => {
            const on = e.target.checked;
            update((s) => ({ ...s, assistAuto: on }));
            track("assist_setting_changed", { setting: "auto", on });
            reportAssistant(on, "ajustes");
          }}
        />
      </label>
      <label className="toggle">
        <span>
          <Hand />
          <span className="toggle-text">
            {profileT.assistMotion}
            <small>{profileT.assistMotionHint}</small>
          </span>
        </span>
        <input
          type="checkbox"
          checked={p.assistMotion !== false}
          onChange={(e) => {
            const on = e.target.checked;
            update((s) => ({ ...s, assistMotion: on }));
            track("assist_setting_changed", { setting: "motion", on });
          }}
        />
      </label>
      <label className="toggle">
        <span>
          <Contrast />
          {profileT.contrast}
        </span>
        <input
          type="checkbox"
          checked={p.highContrast}
          onChange={(e) =>
            update((s) => ({ ...s, highContrast: e.target.checked }))
          }
        />
      </label>
      {remindersSupported() && (
        <label className="toggle">
          <span>
            <BellRing />
            {profileT.reminder}
          </span>
          <input
            type="checkbox"
            checked={p.reminders === true}
            onChange={async (e) => {
              const on = e.target.checked;
              // Ligar pede a permissão do Android; sem ela, a opção volta a desligada.
              const granted = on ? await askReminderPermission() : false;
              update((s) => ({ ...s, reminders: on && granted }));
            }}
          />
        </label>
      )}
      <label className="toggle">
        <span>
          <Timer />
          {profileT.timer}
        </span>
        <input
          type="checkbox"
          checked={p.turnTimer}
          onChange={(e) =>
            update((s) => ({ ...s, turnTimer: e.target.checked }))
          }
        />
      </label>
      <div className="settings-actions">
        <button
          className="test-sound rate-game"
          onClick={() => {
            track("howto_open");
            setHowtoOpen(true);
          }}
        >
          <CircleQuestionMark size={18} /> {howtoText.button}
        </button>
        <button
          className="test-sound"
          disabled={!p.sound}
          onClick={() => playSfx(true, "correct", 3)}
        >
          <Volume2 size={18} /> {profileT.testSound}
        </button>
        <button
          className="test-sound"
          disabled={!p.tutorialDone}
          onClick={() =>
            // Rever o tutorial traz de volta a palavra guiada (confirmada ou pulada antes).
            update((s) => ({
              ...s,
              tutorialDone: false,
              tipsSeen: s.tipsSeen.filter((x) => x !== "palavra"),
            }))
          }
        >
          <Sparkles size={18} />{" "}
          {p.tutorialDone ? profileT.replayTutorial : profileT.tutorialOn}
        </button>
        {canRateInStore() && (
          <button
            className="test-sound rate-game"
            onClick={() => openStoreRating()}
          >
            <ThumbsUp size={18} /> {profileT.rate}
          </button>
        )}
        {feedbackAvailable() && (
          <button
            className="test-sound rate-game"
            onClick={() => setFeedbackOpen(true)}
          >
            <MessageCircleHeart size={18} /> {feedbackT.settingsButton}
          </button>
        )}
      </div>
      {howtoOpen && <HowToPlay onClose={() => setHowtoOpen(false)} />}
      {feedbackOpen && (
        <FeedbackDialog
          source="settings"
          onClose={() => setFeedbackOpen(false)}
        />
      )}
      <Link className="text-link credits-link" to="/credits">
        {profileT.credits}
      </Link>
      <AppVersion />
    </section>
  );
}
/** Nome de cada idioma escrito nele mesmo: quem não lê o idioma atual acha o seu. */
const LANG_NAMES: Record<Lang, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
  fr: "Français",
};
/** Idioma do jogo: trocar grava a escolha e reabre o app na tela inicial. */
function LanguageSetting() {
  const current = lang();
  return (
    <div
      className="toggle language-setting"
      role="group"
      aria-labelledby="language-setting-label"
    >
      <span id="language-setting-label">
        <Languages />
        {profileT.language}
      </span>
      <div className="online-choices">
        {choosableLangs().map((l) => (
          <button
            key={l}
            type="button"
            lang={htmlLang(l)}
            aria-pressed={current === l}
            className={current === l ? "selected" : ""}
            onClick={() => changeLang(l)}
          >
            {LANG_NAMES[l]}
          </button>
        ))}
      </div>
    </div>
  );
}
/** Versão da loja e do pacote em uso (a atualização ao vivo troca só o pacote). */
function AppVersion() {
  const [text, setText] = useState("");
  useEffect(() => {
    let alive = true;
    void appVersion().then((v) => alive && setText(v));
    return () => {
      alive = false;
    };
  }, []);
  return text ? <small className="app-version">{text}</small> : null;
}
/** Resumo do progresso do jogador: fases, estrelas, duelos e desafios do dia. */
function ProfileStats() {
  const p = usePlayer((s) => s.player);
  const results = Object.values(p.duels);
  const wins = results.filter((r) => r === "win").length;
  const draws = results.filter((r) => r === "draw").length;
  const losses = results.filter((r) => r === "loss").length;
  const stars = Object.values(p.stars).reduce((a, b) => a + b, 0);
  const done = Object.keys(p.stars).length;
  // Progresso da jornada de um lado, resultado dos confrontos do outro.
  const groups: [string, [string, string][]][] = [
    [
      profileT.adventure,
      [
        [profileT.levels, `${done}/${levels.length}`],
        [profileT.stars, `${stars}/${levels.length * 3}`],
        [profileT.dailies, String(p.daily.length)],
      ],
    ],
    [
      profileT.duels,
      [
        [profileT.wins, String(wins)],
        [profileT.draws, String(draws)],
        [profileT.losses, String(losses)],
      ],
    ],
  ];
  return (
    <section className="profile-stats" aria-label={profileT.progress}>
      <h2>
        <Trophy size={20} aria-hidden="true" /> {profileT.progress}
      </h2>
      {groups.map(([title, items]) => (
        <div className="stats-group" key={title}>
          <h3>{title}</h3>
          <dl>
            {items.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}
/** Conquistas, uma medalha por vez: as prontas para resgatar vêm primeiro; as já resgatadas, por último. */
/** Largo compacto: setas e "1/9" para listas que não cabem na altura (sem rolar a página). */
function ListPager({
  at,
  pages,
  label,
  onChange,
}: {
  at: number;
  pages: number;
  label: string;
  onChange: (page: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <div className="list-pager">
      <button
        type="button"
        disabled={at === 0}
        aria-label={MT.previousIn(label)}
        onClick={() => onChange(at - 1)}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <span aria-live="polite">
        <span aria-hidden="true">
          {at + 1}/{pages}
        </span>
        <span className="sr-only">{MT.nOfM(at + 1, pages)}</span>
      </span>
      <button
        type="button"
        disabled={at === pages - 1}
        aria-label={MT.nextIn(label)}
        onClick={() => onChange(at + 1)}
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}
function Achievements({
  wide = false,
  limit,
  paged = false,
}: {
  /** Web em tela larga: lista em pé (sem carrossel); `limit` corta a lista da coluna do Resumo. */
  wide?: boolean;
  limit?: number;
  /** Largo compacto: em vez de cortar, mostra `limit` por página com setas e "1/9". */
  paged?: boolean;
}) {
  const p = usePlayer((s) => s.player);
  const [page, setPage] = useState(0);
  const update = usePlayer((s) => s.update);
  const rank = (a: AchievementStatus) => (a.claimed ? 2 : a.done ? 0 : 1);
  // Prontas primeiro; depois as em andamento, da mais perto da meta para a mais longe.
  const list = achievementStatus(p).sort(
    (a, b) => rank(a) - rank(b) || b.progress / b.goal - a.progress / a.goal,
  );
  const claimed = list.filter((a) => a.claimed).length;
  const ready = list.filter((a) => a.done && !a.claimed);
  const readyCoins = ready.reduce((n, a) => n + a.coins, 0);
  const medal = (a: AchievementStatus) => (
    <>
      <img
        className="medal-art"
        src={`/art/conquistas/${a.id}.webp`}
        alt=""
        width={132}
        height={132}
        draggable={false}
      />
      <strong>{a.title}</strong>
      <p>{a.text}</p>
      {!a.done && (
        <span className="achievement-progress">
          <span
            className="bar"
            role="progressbar"
            aria-label={profileT.achievementProgress(a.title)}
            aria-valuenow={a.progress}
            aria-valuemin={0}
            aria-valuemax={a.goal}
          >
            <i style={{ width: `${(a.progress / a.goal) * 100}%` }} />
          </span>
          <small>
            {a.progress}/{a.goal}
          </small>
        </span>
      )}
      {a.claimed ? (
        <span className="achievement-prize">{profileT.claimedOne}</span>
      ) : a.done ? (
        <button
          type="button"
          className="achievement-claim"
          aria-label={profileT.claimLabel(a.coins, a.title)}
          onClick={() => {
            coinSource("conquista");
            update((s) => claimAchievement(s, a.id));
          }}
        >
          {profileT.claim}{" "}
          <span className="claim-reward">
            <CoinIcon size={16} /> +{a.coins}
          </span>
        </button>
      ) : (
        <span
          className="achievement-prize"
          aria-label={profileT.prizeLabel(a.coins)}
        >
          <CoinIcon size={16} /> {profileT.coins(a.coins)}
        </span>
      )}
    </>
  );
  const size = limit ?? list.length;
  const pages = paged ? Math.max(1, Math.ceil(list.length / size)) : 1;
  const at = Math.min(page, pages - 1);
  const start = paged ? at * size : 0;
  return (
    <>
      <div className="achievements-bar">
        <span>
          <Award size={18} aria-hidden="true" />{" "}
          {profileT.claimed(claimed, list.length)}
        </span>
        {ready.length > 1 && (
          <button
            type="button"
            className="achievement-claim claim-all"
            aria-label={profileT.claimAllLabel(readyCoins, ready.length)}
            onClick={() => {
              coinSource("conquista");
              update((s) =>
                ready.reduce((n, a) => claimAchievement(n, a.id), s),
              );
            }}
          >
            {profileT.claimAll} <CoinIcon size={16} /> +{readyCoins}
          </button>
        )}
      </div>
      {wide ? (
        <>
          <ul className="medal-list" aria-label={profileT.achievements}>
            {list.slice(start, start + (limit ?? list.length)).map((a) => (
              <li
                key={a.id}
                className={`medal ${a.done ? "earned" : ""} ${a.claimed ? "claimed" : ""}`}
              >
                {medal(a)}
              </li>
            ))}
          </ul>
          <ListPager
            at={at}
            pages={pages}
            label={profileT.achievements}
            onChange={setPage}
          />
        </>
      ) : (
        <Deck
          className="medal-deck"
          label={profileT.achievements}
          items={list}
          keyOf={(a) => a.id}
          cardProps={(a) => ({
            className: `medal ${a.done ? "earned" : ""} ${a.claimed ? "claimed" : ""}`,
          })}
          render={medal}
        />
      )}
    </>
  );
}
