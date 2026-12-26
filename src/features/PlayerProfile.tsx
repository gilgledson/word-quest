import { CLARITY_MASK } from "../services/clarity";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Mountain,
  Swords,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { FramedAvatar } from "../components/FrameArt";
import { avatarOf } from "../game/avatars";
import { isFrameId } from "../game/frames";
import { locale, serverLang } from "../i18n";
import { onlineText as onlineT } from "../i18n/online";
import { leagueT } from "../i18n/screens";
import { playerT as t } from "../i18n/player";
import type { LeagueEntry, PublicProfile } from "../services/league";
import { loadProfile, profileWeekXp } from "../services/profile";
import {
  onlineAvailable,
  onlineBackend,
  type FriendStatus,
} from "../services/online";
import { enableDuelPush } from "../services/push";
import { track } from "../services/telemetry";
import { tierArt } from "./League";
import { challengeLink } from "./Friends";
import { GiftButton } from "./Gifts";
import { SafetyButton, UnblockButton, useBlocked } from "./playerSafety";
import { safetyT } from "../i18n/safety";
import { markFriendsSeen, myEntry, useInbox } from "./inbox";

/**
 * Perfil de outro jogador (/jogador/:uid), aberto pelo ranking da liga. Referência:
 * docs/referencias/perfil-jogador/perfil-jogador-chatgpt.png. Mostra o perfil público
 * (`profiles/{uid}`); enquanto ele não chega (ou se o jogador ainda não tem um), usa a linha da liga.
 */
type Status = "loading" | "ready" | "missing" | "offline";

/** Nome do país no idioma do jogo, com a bandeira. */
function countryLabel(code: string | undefined) {
  if (!code) return undefined;
  const flag = String.fromCodePoint(
    ...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
  let name = code;
  try {
    name =
      new Intl.DisplayNames([locale()], { type: "region" }).of(code) ?? code;
  } catch {
    /* Sem Intl.DisplayNames: fica o código. */
  }
  return { flag, name };
}

export function PlayerProfilePage() {
  const { uid = "" } = useParams();
  const navigate = useNavigate();
  const row = (useLocation().state as { row?: LeagueEntry } | null)?.row;
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  useEffect(() => {
    let alive = true;
    track("profile_view");
    loadProfile(uid)
      .then((p) => {
        if (!alive) return;
        setProfile(p);
        setStatus(p ? "ready" : "missing");
      })
      .catch(() => alive && setStatus("offline"));
    return () => {
      alive = false;
    };
  }, [uid]);

  // Amizade: o que o servidor diz (amigos, pedido enviado ou recebido); a lista do observador já
  // basta para "amigos" e para um pedido recebido que chegou agora.
  const [friend, setFriend] = useState<FriendStatus | "busy" | "error">();
  const [justSent, setJustSent] = useState(false);
  const isFriend = useInbox((s) => s.friends.some((f) => f.uid === uid));
  const request = useInbox((s) => s.requests.find((r) => r.uid === uid));
  useEffect(() => {
    if (!onlineAvailable() || !uid) return;
    let alive = true;
    void onlineBackend()
      .then((b) => b.friendStatus?.(uid))
      .then((s) => alive && s && setFriend(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [uid]);
  const bond: FriendStatus | "busy" | "error" | undefined = isFriend
    ? "friend"
    : request
      ? "received"
      : friend === "received" || friend === "friend"
        ? "none" // a lista diz que não é mais (recusou ou desfez)
        : friend;
  const askFriend = async () => {
    setFriend("busy");
    try {
      const b = await onlineBackend();
      if (request) {
        await b.answerFriend?.(request, true, myEntry());
        markFriendsSeen([uid]);
        track("friend_accept", { from: "profile" });
        void enableDuelPush({ ask: true });
        setFriend("friend");
        return;
      }
      await b.askFriend?.(uid, myEntry());
      track("friend_request");
      // Quer saber quando o outro aceitar: hora certa de pedir a permissão de avisos.
      void enableDuelPush({ ask: true });
      setFriend("sent");
      setJustSent(true);
    } catch {
      setFriend("error");
    }
  };
  const unfriend = async () => {
    setFriend("busy");
    try {
      await (await onlineBackend()).unfriend?.(uid);
      track("friend_remove");
      useInbox.setState((s) => ({
        friends: s.friends.filter((f) => f.uid !== uid),
      }));
      setFriend("none");
    } catch {
      setFriend("error");
    }
  };

  const blocked = useBlocked(uid);
  const name = profile?.name ?? row?.name ?? "";
  // Duelo só entre jogadores do mesmo idioma (as pistas são no idioma de quem cria a sala).
  const otherLang =
    profile?.lang && profile.lang !== serverLang() ? profile.lang : undefined;
  const avatar = profile?.avatar ?? row?.avatar;
  const frameId = profile?.frame ?? row?.frame;
  const frame = isFrameId(frameId) ? frameId : undefined;
  const plus = (profile?.plus ?? row?.plus) === true;
  const xp = profile ? profileWeekXp(profile) : (row?.xp ?? 0);
  const country = countryLabel(profile?.country);
  const back = () =>
    window.history.length > 1 ? navigate(-1) : navigate("/liga");

  return (
    <div className="player-page">
      <div className="page-heading player-heading">
        <button
          type="button"
          className="player-back"
          onClick={back}
          aria-label={t.back}
        >
          <ArrowLeft size={22} aria-hidden="true" />
        </button>
        <h1>{t.title}</h1>
      </div>
      {!name ? (
        <p className="player-note">
          {status === "loading"
            ? t.loading
            : status === "offline"
              ? t.offline
              : t.missing}
        </p>
      ) : (
        <section className="player-card" aria-label={name}>
          <div className="player-top">
            <span
              className={`player-photo ${frame ? "framed" : ""}`}
              role="img"
              aria-label={t.avatar(name)}
            >
              <FramedAvatar
                opponent={avatarOf(avatar)}
                size={frame ? 96 : 116}
                frame={frame}
                plus={plus}
              />
            </span>
            <div className="player-id">
              <h2 {...CLARITY_MASK}>{name}</h2>
              {profile && (
                <span className="player-league">
                  <img
                    src={tierArt(profile.tier)}
                    alt=""
                    width={30}
                    height={30}
                    draggable={false}
                  />
                  {leagueT.league(leagueT.tiers[profile.tier])}
                </span>
              )}
              <p className="player-xp">
                {t.weekXp} <b>{t.value(xp)}</b>
              </p>
              {country && (
                <span className="player-country">
                  <span aria-hidden="true">{country.flag}</span> {country.name}
                </span>
              )}
            </div>
          </div>
          {profile ? (
            <ul className="player-stats" aria-label={t.stats}>
              <li>
                <Swords size={30} aria-hidden="true" />
                <span>{t.duelWins}</span>
                <b>{t.value(profile.duelWins)}</b>
              </li>
              <li>
                <BookOpen size={30} aria-hidden="true" />
                <span>{t.words}</span>
                <b>{t.value(profile.words)}</b>
              </li>
              <li>
                <Mountain size={30} aria-hidden="true" />
                <span>{t.levels}</span>
                <b>{t.value(profile.levels)}</b>
              </li>
            </ul>
          ) : (
            <p className="player-note small">
              {status === "loading"
                ? t.loading
                : status === "offline"
                  ? t.offline
                  : t.missing}
            </p>
          )}
          {/* Referência: docs/referencias/presentes/perfil-botao-presente-chatgpt.jpg (variação 2):
              Desafiar em cima; amizade e presente lado a lado numa faixa embaixo. */}
          {onlineAvailable() && uid && !blocked && (
            <div className="player-actions">
              {!otherLang && (
                <Link
                  className="button player-challenge"
                  to={challengeLink(uid, name)}
                  onClick={() => track("profile_challenge")}
                >
                  <Swords size={20} aria-hidden="true" /> {t.challenge}
                </Link>
              )}
              <div className="player-actions-row">
                {bond === "friend" ? (
                  <button
                    type="button"
                    className="button player-friend done"
                    disabled
                  >
                    <UserCheck size={20} aria-hidden="true" /> {t.areFriends}
                  </button>
                ) : bond === "sent" ? (
                  <button
                    type="button"
                    className="button player-friend done"
                    disabled
                  >
                    <Check size={20} aria-hidden="true" /> {t.requestSent}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button primary player-friend"
                    disabled={bond === "busy"}
                    onClick={() => void askFriend()}
                  >
                    <UserPlus size={20} aria-hidden="true" />{" "}
                    {bond === "received" ? t.acceptFriend : t.addFriend}
                  </button>
                )}
                {/* Presente para qualquer jogador com perfil público (o banco exige) ou amigo. */}
                {(profile || bond === "friend") && (
                  <GiftButton
                    friend={{ uid, name, avatar, frame }}
                    from="profile"
                  />
                )}
              </div>
            </div>
          )}
          {blocked && (
            <div className="safety-blocked">
              <p className="player-note small">{safetyT.youBlocked}</p>
              <UnblockButton other={{ uid, name }} />
            </div>
          )}
          {otherLang && !blocked && (
            <p className="player-note small">
              {t.otherLang(name, onlineT.langName[otherLang])}
            </p>
          )}
          {justSent && bond === "sent" && !blocked && (
            <p className="player-sent" role="status">
              <Check size={18} aria-hidden="true" /> {t.requestSentNote(name)}
            </p>
          )}
          {bond === "error" && (
            <p className="player-note small" role="alert">
              {t.friendError}
            </p>
          )}
          {bond === "friend" && !blocked && (
            <button
              type="button"
              className="player-unfriend"
              onClick={() => void unfriend()}
            >
              {t.unfriend}
            </button>
          )}
          {onlineAvailable() && uid && (
            <SafetyButton other={{ uid, name }} from="profile" />
          )}
        </section>
      )}
    </div>
  );
}
