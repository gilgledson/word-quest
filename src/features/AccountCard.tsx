/**
 * Conta Google ou Apple: sincronização em segundo plano (AccountSync), cartão "Conta vinculada" do Perfil,
 * janela de conflito e boas-vindas da web. Plano: docs/planos/login-google.md.
 * O Firebase só é baixado quando o jogador usa a conta (services/accountFlow).
 */
import { useEffect, useState } from "react";
import { Cloud, LogOut, Trash2, UserRound } from "lucide-react";
import { usePlayer } from "../stores/player";
import {
  askDelete,
  cancelDelete,
  canMoveGoogleHere,
  checkSession,
  deleteAccountFlow,
  finishRedirectFlow,
  hasPendingProgress,
  linkAppleFlow,
  linkGoogleFlow,
  repairMismatch,
  resolveConflict,
  restartAfterDelete,
  signOutFlow,
  syncNow,
  useAccount,
} from "../services/accountFlow";
import { accountFlag } from "../services/featureFlags";
import {
  appleLoginAvailable,
  googleLoginAvailable,
  inAppBrowser,
  isNativeApp,
} from "../services/googleAvailable";
import { usePlayGamesStatus } from "./PlayGamesCard";
import { accountT as t } from "../i18n/account";
import { isPlus } from "../game/premium";
import { cloudAccount } from "../services/repository";
import { track } from "../services/telemetry";

/** Espera depois da última mudança antes de enviar o progresso (junta várias jogadas). */
export const SYNC_DELAY = 20_000;

/** Mantém o progresso da conta em dia. Não desenha nada. */
export function AccountSync() {
  const ready = usePlayer((s) => s.ready);
  const player = usePlayer((s) => s.player);
  const linked = cloudAccount(player.account);
  useEffect(() => {
    if (ready) void finishRedirectFlow().catch(() => {});
  }, [ready]);
  useEffect(() => {
    if (!ready || !linked) return;
    void checkSession().then(() => syncNow());
  }, [ready, linked]);
  useEffect(() => {
    if (!ready || !linked || !hasPendingProgress()) return;
    const timer = window.setTimeout(() => void syncNow(), SYNC_DELAY);
    return () => window.clearTimeout(timer);
  }, [ready, linked, player]);
  useEffect(() => {
    const flush = () => {
      if (hasPendingProgress()) void syncNow();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", flush);
    };
  }, []);
  const conflict = useAccount((s) => s.conflict);
  const deleting = useAccount((s) => s.deleting);
  if (deleting) return <DeleteDialog />;
  return conflict ? <ConflictDialog /> : null;
}

function GoogleButton({ label }: { label: string }) {
  const busy = useAccount((s) => s.busy);
  if (!isNativeApp() && inAppBrowser())
    return <p className="account-note">{t.inAppBrowser}</p>;
  return (
    <button
      type="button"
      className="account-google"
      disabled={busy}
      onClick={() => void linkGoogleFlow()}
    >
      <GoogleMark />
      {busy ? t.busy : label}
    </button>
  );
}

/** Botão no padrão da Apple: preto, mesma altura do Google (a App Store cobra o mesmo destaque). */
function AppleButton() {
  const busy = useAccount((s) => s.busy);
  return (
    <button
      type="button"
      className="account-google account-apple"
      disabled={busy}
      onClick={() => void linkAppleFlow()}
    >
      <AppleMark />
      {busy ? t.busy : t.continueApple}
    </button>
  );
}

function AppleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
      />
    </svg>
  );
}

/** Entrar com as contas deste aparelho: no iPhone, Apple e Google; no resto, só Google. */
function SignInButtons({ googleLabel }: { googleLabel: string }) {
  const apple = appleLoginAvailable();
  return (
    <>
      {apple && <AppleButton />}
      <GoogleButton label={apple ? t.continueGoogle : googleLabel} />
    </>
  );
}

/** "Conta Apple: a@x". O e-mail escondido da Apple não diz nada ao jogador: fica sem ele. */
function AccountLine({ name, who }: { name: string; who?: string }) {
  const shown = who?.endsWith("@privaterelay.appleid.com") ? undefined : who;
  return (
    <p className="account-who">
      {shown ? t.accountAs(name, shown) : t.accountLinked(name)}
    </p>
  );
}

/** Marca "G" do Google (cores oficiais), como pede a diretriz do botão de login. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"
      />
      <path
        fill="#FBBC05"
        d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}

function Notice() {
  const notice = useAccount((s) => s.notice);
  const text = notice ? t.notice[notice] : "";
  if (!text) return null;
  return (
    <p className={`account-notice ${notice}`} role="status">
      {text}
    </p>
  );
}

/**
 * Cartão "Conta vinculada" do Perfil. Aparece com a flag `googleLink`, ou sempre para quem já tem
 * conta ligada (mesmo com a flag desligada: desligar só esconde NOVAS ligações).
 */
export function AccountCard() {
  const account = usePlayer((s) => s.player.account);
  const playCached = usePlayer((s) => !!s.player.playGames);
  const play = usePlayGamesStatus();
  const sync = useAccount((s) => s.sync);
  const mismatch = useAccount((s) => s.mismatch);
  const busy = useAccount((s) => s.busy);
  const { google, apple } = account ?? {};
  const linked = cloudAccount(account);
  const linkOn = accountFlag("googleLink") && googleLoginAvailable();
  if (!linked && !linkOn) return null;
  const native = isNativeApp();
  return (
    <section className="profile-card account-card" aria-label={t.title}>
      <h2>
        <UserRound size={20} aria-hidden="true" /> {t.title}
      </h2>
      {linked ? (
        <>
          {apple && <AccountLine name="Apple" who={apple.email} />}
          {google && (
            <AccountLine name="Google" who={google.email ?? google.name} />
          )}
          {mismatch === "lost" && (
            <>
              <p className="account-warn">{t.sessionLost}</p>
              <SignInButtons googleLabel={t.signInAgain} />
            </>
          )}
          {mismatch === "other" && (
            <>
              <p className="account-warn">{t.sessionOther}</p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void repairMismatch()}
              >
                {t.finishSwitch}
              </button>
            </>
          )}
          {!mismatch && t.sync[sync] && (
            <p className={`account-sync ${sync}`}>
              <Cloud size={16} aria-hidden="true" /> {t.sync[sync]}
            </p>
          )}
          {!google && !mismatch && linkOn && (
            <>
              <p className="account-note">{t.addGoogle}</p>
              <GoogleButton label={t.link} />
            </>
          )}
        </>
      ) : (
        <>
          <p>{t.intro}</p>
          <p className="account-note">{t.guest}</p>
          <SignInButtons googleLabel={t.link} />
        </>
      )}
      {native && (play.configured || playCached) && (
        <p className="account-note">{t.playGames(play.signedIn)}</p>
      )}
      <p className="account-note">{t.limits}</p>
      <Notice />
      {linked && !native && (
        <button
          type="button"
          className="account-signout"
          disabled={busy}
          onClick={() => void signOutFlow()}
        >
          <LogOut size={16} aria-hidden="true" /> {t.signOut}
        </button>
      )}
      {!mismatch && (
        <button
          type="button"
          className="account-delete"
          disabled={busy}
          onClick={askDelete}
        >
          <Trash2 size={16} aria-hidden="true" /> {t.deleteAccount}
        </button>
      )}
    </section>
  );
}

/** Excluir a conta: o que some, a confirmação e o fim (o jogo recomeça do zero). */
export function DeleteDialog() {
  const done = useAccount((s) => s.deleting === "done");
  const busy = useAccount((s) => s.busy);
  const plus = usePlayer((s) => isPlus(s.player));
  const apple = usePlayer((s) => !!s.player.account?.apple);
  const title = done ? t.deletedTitle : t.deleteTitle;
  return (
    <div className="swap-backdrop">
      <div
        className="swap-dialog account-conflict account-deletion"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <h2>{title}</h2>
        {done ? (
          <p>{t.deletedText}</p>
        ) : (
          <>
            <p>{t.deleteText}</p>
            <p className="account-warn">{t.deleteWarn}</p>
            {plus && <p>{t.deletePlus}</p>}
            {apple && appleLoginAvailable() && <p>{t.deleteApple}</p>}
          </>
        )}
        <div className="swap-actions">
          {done ? (
            <button
              type="button"
              className="primary"
              autoFocus
              onClick={restartAfterDelete}
            >
              {t.deletedRestart}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => void deleteAccountFlow()}
              >
                {busy ? t.deleting : t.deleteForever}
              </button>
              <button
                type="button"
                className="primary"
                autoFocus
                disabled={busy}
                onClick={cancelDelete}
              >
                {t.keepAccount}
              </button>
            </>
          )}
        </div>
        <Notice />
      </div>
    </div>
  );
}

/** Escolha quando a conta Google ou Apple já tem outro perfil. Nada é juntado em nenhuma opção. */
export function ConflictDialog() {
  const conflict = useAccount((s) => s.conflict);
  const busy = useAccount((s) => s.busy);
  const me = usePlayer((s) => s.player);
  const [confirm, setConfirm] = useState<"switch" | "move">();
  if (!conflict) return null;
  const other = conflict.other.summary;
  const name = conflict.provider === "apple" ? "Apple" : "Google";
  const canMove =
    conflict.provider === "google" && canMoveGoogleHere(me, other);
  const myWords = Object.values(me.wordsFound).reduce(
    (a, l) => a + l.length,
    0,
  );
  return (
    <div className="swap-backdrop">
      <div
        className="swap-dialog account-conflict"
        role="dialog"
        aria-modal="true"
        aria-label={t.conflictTitle(name)}
      >
        <h2>{t.conflictTitle(name)}</h2>
        <p>{t.conflictText}</p>
        <div className="account-compare">
          <div>
            <span className="eyebrow">{t.thisDevice}</span>
            <b>{me.name}</b>
            <small>{t.summary(Object.keys(me.stars).length, myWords)}</small>
          </div>
          <div>
            <span className="eyebrow">{t.otherProfile(name)}</span>
            {other ? (
              <>
                <b>{other.name ?? "—"}</b>
                <small>{t.summary(other.levels, other.words)}</small>
              </>
            ) : (
              <small>{t.noSummary}</small>
            )}
          </div>
        </div>
        {confirm === "switch" && <p className="account-warn">{t.switchWarn}</p>}
        {confirm === "move" && (
          <p className="account-warn">{t.moveWarn(other?.name ?? "—")}</p>
        )}
        <div className="swap-actions">
          {confirm ? (
            <>
              <button type="button" onClick={() => setConfirm(undefined)}>
                {t.cancel}
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => void resolveConflict(confirm)}
              >
                {busy
                  ? t.busy
                  : confirm === "move"
                    ? t.confirmMove
                    : t.confirmSwitch(name)}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setConfirm("switch")}>
                {t.switchTo(name)}
              </button>
              <button
                type="button"
                className={canMove ? undefined : "primary"}
                autoFocus={!canMove}
                onClick={() => void resolveConflict("stay")}
              >
                {t.stay}
              </button>
              {canMove && (
                <button
                  type="button"
                  className="primary account-move"
                  autoFocus
                  onClick={() => {
                    track("google_move_shown");
                    setConfirm("move");
                  }}
                >
                  {t.moveHere}
                </button>
              )}
            </>
          )}
        </div>
        <Notice />
      </div>
    </div>
  );
}

/**
 * Boas-vindas da web (nunca antes da 1ª partida: a home só aparece depois da 1ª vitória). Não
 * obrigatório: "Continuar como visitante" fecha e não volta.
 */
export function AccountWelcome() {
  const show = usePlayer(
    (s) =>
      !s.player.account &&
      !s.player.accountWelcomeSeen &&
      Object.keys(s.player.stars).length > 0,
  );
  const update = usePlayer((s) => s.update);
  useEffect(() => {
    if (show && !isNativeApp() && accountFlag("googleLink"))
      track("account_welcome_shown");
  }, [show]);
  if (!show || isNativeApp() || !accountFlag("googleLink")) return null;
  const dismiss = () => {
    track("account_welcome_guest");
    update((p) => ({ ...p, accountWelcomeSeen: true }));
  };
  return (
    <section className="profile-card account-card account-welcome">
      <h2>{t.welcomeTitle}</h2>
      <p>{t.intro}</p>
      <GoogleButton label={t.continueGoogle} />
      <button type="button" className="account-guest" onClick={dismiss}>
        {t.continueGuest}
      </button>
      <Notice />
    </section>
  );
}
