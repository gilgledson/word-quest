/**
 * Presentes entre jogadores (regras em game/gifts): a janela de enviar (aberta pelo perfil de
 * qualquer jogador e pela lista de amigos) e a lista de presentes recebidos, com a revelação ao abrir. Quem envia paga
 * com moedas do jogo e precisa estar conectado ao Google Play Games.
 */
import { CLARITY_MASK } from "../services/clarity";
import { GameTabs } from "../components/GameTabs";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Gift as GiftIcon, X } from "lucide-react";
import { CoinIcon } from "../components/CoinIcon";
import { FramedAvatar } from "../components/FrameArt";
import { OpponentAvatar } from "../components/OpponentAvatar";
import { avatarOf } from "../game/avatars";
import { isBoardId, wearBoard, type BoardId } from "../game/boards";
import { isFrameId, wearFrame, type FrameId } from "../game/frames";
import {
  claimSeasonGift,
  GIFT_COINS,
  GIFT_KINDS,
  giftItems,
  giftPrice,
  openGift,
  payGift,
  SEASON_GIFT,
  seasonGiftDue,
  type GiftContent,
  type GiftKind,
} from "../game/gifts";
import { giftT as t } from "../i18n/player";
import { framesT } from "../i18n/screens";
import { coinSource } from "../services/coinFlow";
import { isIos } from "../services/ios";
import { onlineBackend, type Gift } from "../services/online";
import { track } from "../services/telemetry";
import { dailyClaimedThisOpen } from "./openFlags";
import { usePlayer } from "../stores/player";
import { rewardOf } from "../game/loginReward";
import { today } from "../data/catalog";
import { remindersSupported } from "../services/reminders";
import { useLeague } from "./League";
import { InboxFace, myEntry, useInbox } from "./inbox";
import { BoardSwatch } from "./ShopFrames";
import { signIn, usePlayGamesStatus } from "./PlayGamesCard";

/** Amigo que recebe (o que a lista de amigos ou o perfil já sabem dele). */
export interface GiftFriend {
  uid: string;
  name: string;
  avatar?: string;
  frame?: string;
}

/** No navegador de desenvolvimento, `localStorage["wordquest.giftsDev"] = "1"` libera o envio. */
export const GIFTS_DEV_KEY = "wordquest.giftsDev";
function devOverride() {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem(GIFTS_DEV_KEY) === "1";
  } catch {
    return false;
  }
}

/** Nome do item no idioma do jogo. */
export function giftItemName(kind: GiftKind, item: string) {
  if (kind === "avatar") return avatarOf(item).name;
  if (kind === "frame") return framesT.names[item] ?? item;
  if (kind === "board" && isBoardId(item)) return framesT.boardNames[item];
  return item;
}

/** O que o presente é, em palavras ("100 moedas", "Moldura Lava do Vulcão"). */
export function giftLabel(g: GiftContent) {
  if (g.kind === "coins") return t.coinsName(g.amount ?? 0);
  const name = giftItemName(g.kind, g.item ?? "");
  return g.kind === "avatar"
    ? t.prizeAvatar(name)
    : g.kind === "frame"
      ? t.prizeFrame(name)
      : t.prizeBoard(name);
}

/** A arte do presente: moedas, o rosto, o rosto do amigo na moldura ou a mini grade. */
function GiftArt({
  gift,
  size,
  face,
}: {
  gift: GiftContent;
  size: number;
  /** Avatar mostrado dentro da moldura (o do amigo ao escolher; o próprio ao abrir). */
  face?: string;
}) {
  if (gift.kind === "coins")
    return (
      <span className="gift-art coins" aria-hidden="true">
        <CoinIcon size={Math.round(size * 0.6)} />
      </span>
    );
  if (gift.kind === "avatar")
    return (
      <span className="gift-art" aria-hidden="true">
        <OpponentAvatar opponent={avatarOf(gift.item)} size={size} />
      </span>
    );
  if (gift.kind === "frame")
    return (
      <span className="gift-art" aria-hidden="true">
        <FramedAvatar
          opponent={avatarOf(face)}
          size={Math.round(size * 0.8)}
          frame={gift.item as FrameId}
        />
      </span>
    );
  return (
    <span className="gift-art" aria-hidden="true">
      <BoardSwatch board={gift.item as BoardId} size="small" />
    </span>
  );
}

/** Janela por cima de tudo, fechada pelo X, pelo fundo ou pelo Esc. */
function Sheet({
  title,
  onClose,
  className = "",
  children,
}: {
  title: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return createPortal(
    <div
      className="notif-backdrop gift-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div
        ref={box}
        className={`notif-panel gift-panel ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="notif-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="notif-close"
            aria-label={t.close}
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const firstOf = (kind: GiftKind): GiftContent =>
  kind === "coins"
    ? { kind, amount: GIFT_COINS[1], msg: 0 }
    : { kind, item: giftItems(kind)[0], msg: 0 };

/** Janela de enviar um presente para `friend`. */
export function GiftSheet({
  friend,
  onClose,
}: {
  friend: GiftFriend;
  onClose: () => void;
}) {
  const coins = usePlayer((s) => s.player.coins);
  const update = usePlayer((s) => s.update);
  const pg = usePlayGamesStatus();
  const allowed = pg.signedIn || devOverride();
  const [kind, setKind] = useState<GiftKind>("coins");
  const [choice, setChoice] = useState<GiftContent>(firstOf("coins"));
  const [msg, setMsg] = useState(0);
  const [status, setStatus] = useState<"idle" | "busy" | "sent" | "error">(
    "idle",
  );
  useEffect(() => {
    track("gift_sheet_open");
  }, []);

  /** O amigo já usa este item (o perfil mostra): não adianta mandar. */
  const theyUse = (g: GiftContent) =>
    (g.kind === "avatar" && g.item === friend.avatar) ||
    (g.kind === "frame" && g.item === friend.frame);

  const gift: GiftContent = { ...choice, msg };
  const price = giftPrice(gift);
  const short = price - coins;

  const send = async () => {
    if (status === "busy" || short > 0 || theyUse(gift)) return;
    setStatus("busy");
    try {
      const b = await onlineBackend();
      if (!b.sendGift) throw new Error("sem presentes");
      await b.sendGift(friend.uid, gift, myEntry());
      // As moedas só saem depois que o servidor aceitou: falhar não gasta nada.
      coinSource("presente_enviado");
      update((p) => payGift(p, gift));
      track("gift_sent", {
        kind: gift.kind,
        item: gift.item ?? String(gift.amount),
        price,
      });
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  };

  const pick = (k: GiftKind) => {
    setKind(k);
    if (choice.kind !== k) setChoice(firstOf(k));
  };

  return (
    <Sheet title={t.title(friend.name)} onClose={onClose}>
      {status === "sent" ? (
        <div className="gift-done" role="status">
          <GiftArt gift={gift} size={72} face={friend.avatar} />
          <p>
            <Check size={18} aria-hidden="true" /> {t.sent(friend.name)}
          </p>
          <button type="button" className="button primary" onClick={onClose}>
            {t.ok}
          </button>
        </div>
      ) : !allowed ? (
        <div className="gift-gate">
          <p>
            {pg.configured ? t.needPlayGames : isIos() ? t.notOnIos : t.appOnly}
          </p>
          {pg.configured && (
            <button
              type="button"
              className="button primary"
              onClick={() => {
                track("gift_playgames_tap");
                void signIn();
              }}
            >
              {t.signIn}
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="gift-balance">
            <CoinIcon size={18} /> <b>{coins}</b>
          </p>
          <GameTabs
            className="gift-tabs"
            ariaLabel={t.tabsLabel}
            value={kind}
            onChange={pick}
            tabs={GIFT_KINDS.map((k) => ({ id: k, label: t.tabs[k] }))}
          />
          <ul className="gift-grid" role="tabpanel" aria-label={t.tabs[kind]}>
            {(kind === "coins"
              ? GIFT_COINS.map((amount): GiftContent => ({ kind, amount, msg }))
              : giftItems(kind).map((item): GiftContent => ({
                  kind,
                  item,
                  msg,
                }))
            ).map((g) => {
              const key = g.item ?? String(g.amount);
              const on =
                choice.kind === g.kind &&
                (choice.item ?? String(choice.amount)) === key;
              const using = theyUse(g);
              const cost = giftPrice(g);
              const name =
                g.kind === "coins"
                  ? t.coinsName(g.amount!)
                  : giftItemName(g.kind, g.item!);
              return (
                <li key={key}>
                  <button
                    type="button"
                    className={`gift-option ${on ? "on" : ""}`}
                    aria-pressed={on}
                    aria-label={t.itemLabel(name, cost)}
                    disabled={using}
                    onClick={() => setChoice(g)}
                  >
                    <GiftArt gift={g} size={52} face={friend.avatar} />
                    <span className="gift-option-name">
                      {g.kind === "coins" ? g.amount : name}
                    </span>
                    <span className="gift-option-price">
                      {using ? (
                        t.theyUse
                      ) : (
                        <>
                          <CoinIcon size={13} /> {cost}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <fieldset className="gift-messages">
            <legend>{t.messageTitle}</legend>
            {t.messages.map((text, i) => (
              <label key={i} className={msg === i ? "on" : ""}>
                <input
                  type="radio"
                  name="gift-msg"
                  checked={msg === i}
                  onChange={() => setMsg(i)}
                />
                {text}
              </label>
            ))}
          </fieldset>
          {status === "error" && (
            <p className="player-note small" role="alert">
              {t.error}
            </p>
          )}
          <button
            type="button"
            className="button primary gift-send"
            disabled={status === "busy" || short > 0 || theyUse(gift)}
            onClick={() => void send()}
          >
            <GiftIcon size={20} aria-hidden="true" />{" "}
            {short > 0 ? t.missing(short) : t.sendFor(price)}
          </button>
        </>
      )}
    </Sheet>
  );
}

/** Botão "Enviar presente" que abre a janela (perfil do amigo e lista de amigos). */
export function GiftButton({
  friend,
  compact,
  from,
}: {
  friend: GiftFriend;
  /** Só o ícone (linha da lista de amigos). */
  compact?: boolean;
  /** De onde veio o toque (medição). */
  from: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={compact ? "friend-gift" : "button player-gift"}
        aria-label={t.sendOf(friend.name)}
        onClick={() => {
          track("gift_tap", { from });
          setOpen(true);
        }}
      >
        <GiftIcon size={compact ? 18 : 20} aria-hidden="true" />
        {!compact && <> {t.send}</>}
      </button>
      {open && <GiftSheet friend={friend} onClose={() => setOpen(false)} />}
    </>
  );
}

interface Opened {
  gift: Gift;
  converted: number;
}

/** A revelação do presente aberto: o que veio, de quem, o recado e o que dá para fazer. */
function GiftReveal({
  opened,
  onClose,
}: {
  opened: Opened;
  onClose: () => void;
}) {
  const { gift, converted } = opened;
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const [giveBack, setGiveBack] = useState(false);
  const item = gift.item ?? "";
  const inUse =
    (gift.kind === "avatar" && player.avatar === item) ||
    (gift.kind === "frame" && player.frame === item) ||
    (gift.kind === "board" && player.board === item);
  const wear = () => {
    track("gift_use", { kind: gift.kind });
    update((p) =>
      gift.kind === "avatar"
        ? { ...p, avatar: item }
        : gift.kind === "frame" && isFrameId(item)
          ? wearFrame(p, item)
          : gift.kind === "board" && isBoardId(item)
            ? wearBoard(p, item)
            : p,
    );
  };
  if (giveBack)
    return (
      <GiftSheet
        friend={{
          uid: gift.from,
          name: gift.name,
          avatar: gift.avatar,
          frame: gift.frame,
        }}
        onClose={onClose}
      />
    );
  return (
    <Sheet title={t.from(gift.name)} onClose={onClose} className="gift-reveal">
      <div className="gift-reveal-body" role="status">
        <span className="gift-reveal-art">
          <GiftArt gift={gift} size={96} face={player.avatar} />
        </span>
        <b className="gift-prize">{giftLabel(gift)}</b>
        <p className="gift-note">“{t.messages[gift.msg] ?? t.messages[0]}”</p>
        {converted > 0 && (
          <p className="gift-converted">
            <CoinIcon size={16} /> {t.converted(converted)}
          </p>
        )}
      </div>
      <div className="gift-reveal-actions">
        {gift.kind !== "coins" &&
          converted === 0 &&
          (inUse ? (
            <span className="gift-in-use" role="status">
              <Check size={18} aria-hidden="true" /> {t.inUse}
            </span>
          ) : (
            <button type="button" className="button primary" onClick={wear}>
              {t.useNow}
            </button>
          ))}
        <button
          type="button"
          className="button player-gift"
          onClick={() => {
            track("gift_give_back");
            setGiveBack(true);
          }}
        >
          <GiftIcon size={18} aria-hidden="true" /> {t.giveBack}
        </button>
        <button type="button" className="button" onClick={onClose}>
          {t.ok}
        </button>
      </div>
    </Sheet>
  );
}

/** Abre o presente: tira da caixa no servidor e só então credita (um aparelho só leva). */
export async function claimAndOpen(gift: Gift): Promise<Opened | undefined> {
  const b = await onlineBackend();
  const claimed = (await b.claimGift?.(gift.id)) ?? false;
  useInbox.setState((s) => ({
    gifts: s.gifts.filter((g) => g.id !== gift.id),
  }));
  if (!claimed) return undefined;
  const { player, update } = usePlayer.getState();
  const result = openGift(player, gift);
  // A origem das moedas só vale se o saldo muda (senão marcaria a próxima mudança por engano).
  if (result.player.coins !== player.coins) coinSource("presente");
  update((p) => openGift(p, gift).player);
  track("gift_opened", {
    kind: gift.kind,
    item: gift.item ?? String(gift.amount),
    converted: result.converted > 0 ? 1 : 0,
  });
  return { gift, converted: result.converted };
}

/**
 * Presentes recebidos ainda fechados, cada um com Abrir (sino e aba Amigos). Fica montada mesmo sem
 * presentes, para a revelação continuar na tela depois que o último sai da lista. `section` põe o
 * título (aba Amigos).
 */
export function GiftList({ section }: { section?: boolean }) {
  const gifts = useInbox((s) => s.gifts);
  const [busy, setBusy] = useState("");
  const [opened, setOpened] = useState<Opened>();
  const open = async (g: Gift) => {
    setBusy(g.id);
    try {
      const result = await claimAndOpen(g);
      if (result) setOpened(result);
    } catch {
      /* Sem internet: o presente fica para abrir depois. */
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      {gifts.length > 0 && section && <h2>{t.receivedTitle}</h2>}
      {gifts.length > 0 && (
        <ul className="inbox-list gift-list" aria-label={t.receivedTitle}>
          {gifts.map((g) => (
            <li key={g.id} className="inbox-row friend gift-row">
              <InboxFace avatar={g.avatar} frame={g.frame} />
              <span className="inbox-who" aria-label={t.from(g.name)}>
                <b {...CLARITY_MASK}>{g.name}</b>
                <small>{t.verb}</small>
              </span>
              <button
                type="button"
                className="inbox-accept gift-open"
                disabled={busy === g.id}
                aria-label={t.openOf(g.name)}
                onClick={() => void open(g)}
              >
                <GiftIcon size={18} aria-hidden="true" /> {t.open}
              </button>
            </li>
          ))}
        </ul>
      )}
      {opened && (
        <GiftReveal opened={opened} onClose={() => setOpened(undefined)} />
      )}
    </>
  );
}

/**
 * Presente do próprio jogo (SEASON_GIFT, em game/gifts) na tela inicial: aparece uma vez, depois
 * da recompensa do dia, do convite ao lembrete e do resultado da liga, para não empilhar janelas.
 * Fechar (X, fundo, Legal!) também guarda o presente; "Usar agora" já põe a moldura.
 */
export function SeasonGiftFlow() {
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const leagueResult = useLeague((s) => s.result);
  const [shown, setShown] = useState(false);
  const due =
    player.tutorialDone &&
    rewardOf(player.loginReward, today()).claimed &&
    !(remindersSupported() && player.reminders === undefined) &&
    !leagueResult &&
    // A recompensa diária acabou de abrir nesta abertura: o presente fica para a próxima.
    !dailyClaimedThisOpen() &&
    seasonGiftDue(player);
  useEffect(() => {
    if (due && !shown) {
      setShown(true);
      track("season_gift_shown", { id: SEASON_GIFT.id });
    }
  }, [due, shown]);
  if (!due) return null;
  const gift = SEASON_GIFT.content;
  const item = gift.item as FrameId;
  const claim = (wear: boolean) => {
    const { converted } = claimSeasonGift(usePlayer.getState().player);
    if (converted > 0) coinSource("presente");
    update((p) => {
      const next = claimSeasonGift(p).player;
      return wear && converted === 0 ? wearFrame(next, item) : next;
    });
    track("season_gift_opened", {
      id: SEASON_GIFT.id,
      wear: wear ? 1 : 0,
      converted: converted > 0 ? 1 : 0,
    });
  };
  const owned = isFrameId(item) && (player.frames ?? []).includes(item);
  return (
    <Sheet
      title={t.seasonTitle}
      onClose={() => claim(false)}
      className="gift-reveal season-gift"
    >
      <div className="gift-reveal-body" role="status">
        <span className="gift-reveal-art">
          <GiftArt gift={gift} size={96} face={player.avatar} />
        </span>
        <b className="gift-prize">{giftLabel(gift)}</b>
        <p className="gift-note">{t.seasonNote}</p>
        {owned && (
          <p className="gift-converted">
            <CoinIcon size={16} /> {t.converted(giftPrice(gift))}
          </p>
        )}
      </div>
      <div className="gift-reveal-actions">
        {!owned && (
          <button
            type="button"
            className="button primary"
            onClick={() => claim(true)}
          >
            {t.useNow}
          </button>
        )}
        <button type="button" className="button" onClick={() => claim(false)}>
          {t.ok}
        </button>
      </div>
    </Sheet>
  );
}
