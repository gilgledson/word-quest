/**
 * Conta Google: sincronização em segundo plano (AccountSync), cartão "Conta vinculada" do Perfil,
 * janela de conflito e boas-vindas da web. Plano: docs/planos/login-google.md.
 * O Firebase só é baixado quando o jogador usa a conta (services/accountFlow).
 */
import { useEffect, useState } from "react";
import { Cloud, LogOut, UserRound } from "lucide-react";
import { usePlayer } from "../stores/player";
import {
  canMoveGoogleHere,
  checkSession,
  finishRedirectFlow,
  hasPendingProgress,
  linkGoogleFlow,
  repairMismatch,
  resolveConflict,
  signOutFlow,
  syncNow,
  useAccount,
} from "../services/accountFlow";
import { accountFlag } from "../services/featureFlags";
import {
  googleLoginAvailable,
  inAppBrowser,
  isNativeApp,
} from "../services/googleAvailable";
import { usePlayGamesStatus } from "./PlayGamesCard";
import { accountT as t } from "../i18n/account";
import { track } from "../services/telemetry";

/** Espera depois da última mudança antes de enviar o progresso (junta várias jogadas). */
export const SYNC_DELAY = 20_000;

/** Mantém o progresso da conta em dia. Não desenha nada. */
export function AccountSync() {
  const ready = usePlayer((s) => s.ready);
  const player = usePlayer((s) => s.player);
  const hasGoogle = !!player.account?.google;
  useEffect(() => {
    if (ready) void finishRedirectFlow().catch(() => {});
  }, [ready]);
  useEffect(() => {
    if (!ready || !hasGoogle) return;
    void checkSession().then(() => syncNow());
  }, [ready, hasGoogle]);
  useEffect(() => {
    if (!ready || !hasGoogle || !hasPendingProgress()) return;
    const timer = window.setTimeout(() => void syncNow(), SYNC_DELAY);
    return () => window.clearTimeout(timer);
  }, [ready, hasGoogle, player]);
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
 * conta Google (mesmo com a flag desligada: desligar só esconde NOVAS ligações).
 */
export function AccountCard() {
  const account = usePlayer((s) => s.player.account);
  const playCached = usePlayer((s) => !!s.player.playGames);
  const play = usePlayGamesStatus();
  const sync = useAccount((s) => s.sync);
  const mismatch = useAccount((s) => s.mismatch);
  const busy = useAccount((s) => s.busy);
  const google = account?.google;
  const linkOn = accountFlag("googleLink") && googleLoginAvailable();
  if (!google && !linkOn) return null;
  const native = isNativeApp();
  return (
    <section className="profile-card account-card" aria-label={t.title}>
      <h2>
        <UserRound size={20} aria-hidden="true" /> {t.title}
      </h2>
      {google ? (
        <>
          <p className="account-who">
            {google.email || google.name
              ? t.googleAs(google.email ?? google.name ?? "")
              : t.googleLinked}
          </p>
          {mismatch === "lost" && (
            <>
              <p className="account-warn">{t.sessionLost}</p>
              <GoogleButton label={t.signInAgain} />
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
        </>
      ) : (
        <>
          <p>{t.intro}</p>
          <p className="account-note">{t.guest}</p>
          <GoogleButton label={t.link} />
        </>
      )}
      {native && (play.configured || playCached) && (
        <p className="account-note">{t.playGames(play.signedIn)}</p>
      )}
      <p className="account-note">{t.limits}</p>
      <Notice />
      {google && !native && (
        <button
          type="button"
          className="account-signout"
          disabled={busy}
          onClick={() => void signOutFlow()}
        >
          <LogOut size={16} aria-hidden="true" /> {t.signOut}
        </button>
      )}
    </section>
  );
}

/** Escolha quando a conta Google já tem outro perfil. Nada é juntado em nenhuma opção. */
export function ConflictDialog() {
  const conflict = useAccount((s) => s.conflict);
  const busy = useAccount((s) => s.busy);
  const me = usePlayer((s) => s.player);
  const [confirm, setConfirm] = useState<"switch" | "move">();
  if (!conflict) return null;
  const other = conflict.other.summary;
  const canMove = canMoveGoogleHere(me, other);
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
        aria-label={t.conflictTitle}
      >
        <h2>{t.conflictTitle}</h2>
        <p>{t.conflictText}</p>
        <div className="account-compare">
          <div>
            <span className="eyebrow">{t.thisDevice}</span>
            <b>{me.name}</b>
            <small>{t.summary(Object.keys(me.stars).length, myWords)}</small>
          </div>
          <div>
            <span className="eyebrow">{t.googleProfile}</span>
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
                    : t.confirmSwitch}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setConfirm("switch")}>
                {t.switchTo}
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
