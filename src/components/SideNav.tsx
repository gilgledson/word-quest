import { Link, useLocation } from "react-router-dom";
import {
  BookOpen,
  CalendarDays,
  Compass,
  Shapes,
  Store,
  UserRound,
  Star,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { usePlayer } from "../stores/player";
import { claimableCount } from "../game/achievements";
import { shellT as t } from "../i18n/screens";
import { wideT as w } from "../i18n/wide";
import { onlineAvailable } from "../services/online";
import { bookEnabled } from "../services/featureFlags";
import { track } from "../services/telemetry";
import { onlineText as onlineT } from "../i18n/online";
import { CLARITY_MASK } from "../services/clarity";
import { FramedAvatar } from "./FrameArt";
import { avatarOf } from "../game/avatars";
import { currentFrame } from "../game/frames";
import { isPlus } from "../game/premium";

type Item = {
  to: string;
  label: string;
  icon: ReactNode;
  /** Endereços que acendem este item além do próprio `to`. */
  also?: string[];
  badge?: number;
};

/** Item aceso pelo endereço: a Aventura também no mapa; o Online também no Construtor. */
export function sideNavActive(
  items: Pick<Item, "to" | "also">[],
  path: string,
) {
  return (
    items.find(({ to, also = [] }) =>
      [to, ...also].some((p) =>
        p === "/" ? path === "/" : path === p || path.startsWith(`${p}/`),
      ),
    )?.to ?? ""
  );
}

/**
 * Menu lateral da versão web em tela larga (no lugar da barra de baixo do celular). Referência:
 * docs/referencias/web-larga-chatgpt.webp.
 */
function useSideNavItems(): Item[] {
  const toClaim = usePlayer((s) => claimableCount(s.player));
  return [
    {
      to: "/",
      label: t.navAdventure,
      icon: <Compass />,
      also: ["/map", "/torre"],
    },
    ...(onlineAvailable()
      ? [
          {
            to: "/online",
            label: w.navOnline,
            icon: <Users />,
            also: ["/construtor", "/liga", "/jogador"],
          },
        ]
      : []),
    { to: "/casual", label: t.navCasual, icon: <Shapes /> },
    { to: "/daily", label: t.navDaily, icon: <CalendarDays /> },
    { to: "/loja", label: t.navShop, icon: <Store /> },
    ...(bookEnabled()
      ? [{ to: "/livro", label: w.navBook, icon: <BookOpen /> }]
      : []),
    {
      to: "/profile",
      label: t.navProfile,
      icon: <UserRound />,
      badge: toClaim > 0 ? toClaim : undefined,
    },
  ];
}

export function SideNav() {
  const { pathname } = useLocation();
  const items = useSideNavItems();
  const active = sideNavActive(items, pathname);
  return (
    <nav className="side-nav" aria-label={t.mainNav}>
      <ul>
        {items.map((it) => (
          <li key={it.to}>
            <Link
              to={it.to}
              className={it.to === active ? "active" : undefined}
              aria-current={it.to === active ? "page" : undefined}
              onClick={() => track("side_nav", { to: it.to })}
            >
              {it.icon}
              <span>{it.label}</span>
              {it.badge && (
                <i className="side-nav-badge" aria-label={t.toClaim(it.badge)}>
                  {it.badge}
                </i>
              )}
            </Link>
          </li>
        ))}
      </ul>
      <p className="side-nav-foot">
        <span>{t.footer1}</span>
        <span>{t.footer2}</span>
      </p>
    </nav>
  );
}

/** Chip do jogador no topo da tela larga: avatar com moldura, nome e estrelas; abre o Perfil. */
export function PlayerChip() {
  const p = usePlayer((s) => s.player);
  const stars = Object.values(p.stars ?? {}).reduce((a, n) => a + (n || 0), 0);
  const name = p.name.trim() || onlineT.defaultPlayer;
  return (
    <Link
      className="player-chip"
      to="/profile"
      aria-label={w.profileChip(name)}
    >
      <FramedAvatar
        opponent={avatarOf(p.avatar)}
        size={currentFrame(p) ? 30 : 46}
        frame={currentFrame(p)}
        plus={isPlus(p)}
      />
      <span>
        <b {...CLARITY_MASK}>{name}</b>
        <small>
          <Star size={13} fill="currentColor" aria-hidden="true" />{" "}
          {w.stars(stars)}
        </small>
      </span>
    </Link>
  );
}
