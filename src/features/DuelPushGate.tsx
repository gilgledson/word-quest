/**
 * Duelo por turnos contra pessoas só com os avisos ligados (pedido do dono, 18/12/2026): sem eles o
 * jogador não sabe que é a vez dele e a partida morre (17–18/12: 13 partidas paradas por 7–47 h).
 *
 * Antes de buscar rival, criar sala ou entrar por código, confere a permissão. Sem ela, mostra esta
 * tela: "Ativar avisos" abre a janela do Android; quem não quiser joga contra o computador (busca)
 * ou volta (sala de amigo). Quem já recusou de vez vê o caminho nas configurações do celular.
 * Na web, nas versões sem o plugin de push e com `flags.pushGate: false`, nada muda.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { BellRing, Bot } from "lucide-react";
import { lang } from "../i18n";
import { askDuelPush, pushState, pushSupported } from "../services/push";
import { pushGateEnabled } from "../services/featureFlags";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";

const TEXT = {
  pt: {
    title: "Ative os avisos para jogar por turnos",
    body: "No duelo por turnos cada um joga na sua hora. Avisamos quando for a sua vez, para a partida não ficar parada.",
    allow: "Ativar avisos",
    bot: "Jogar contra o computador",
    back: "Agora não",
    deniedTitle: "Os avisos estão desligados",
    denied:
      "Para jogar por turnos com pessoas, ligue as notificações do WordQuest: Configurações do celular › Apps › WordQuest › Notificações.",
    retry: "Já liguei, tentar de novo",
  },
  es: {
    title: "Activa los avisos para jugar por turnos",
    body: "En el duelo por turnos cada uno juega a su hora. Te avisamos cuando sea tu turno para que la partida no se quede parada.",
    allow: "Activar avisos",
    bot: "Jugar contra la computadora",
    back: "Ahora no",
    deniedTitle: "Los avisos están desactivados",
    denied:
      "Para jugar por turnos con personas, activa las notificaciones de WordQuest: Ajustes del teléfono › Apps › WordQuest › Notificaciones.",
    retry: "Ya las activé, intentar de nuevo",
  },
  en: {
    title: "Turn on alerts to play turn by turn",
    body: "In a turn-based duel each player moves when they can. We'll let you know when it's your turn so the match doesn't stall.",
    allow: "Turn on alerts",
    bot: "Play against the computer",
    back: "Not now",
    deniedTitle: "Alerts are off",
    denied:
      "To play turn by turn with people, turn on WordQuest notifications: phone Settings › Apps › WordQuest › Notifications.",
    retry: "I turned them on, try again",
  },
  fr: {
    title: "Active les notifications pour jouer au tour par tour",
    body: "Dans un duel au tour par tour, chacun joue quand il peut. On te prévient quand c'est à toi, pour que la partie ne reste pas bloquée.",
    allow: "Activer les notifications",
    bot: "Jouer contre l'ordinateur",
    back: "Pas maintenant",
    deniedTitle: "Les notifications sont désactivées",
    denied:
      "Pour jouer au tour par tour avec d'autres joueurs, active les notifications de WordQuest\u00a0: Réglages du téléphone › Applis › WordQuest › Notifications.",
    retry: "C'est activé, réessayer",
  },
} as const;

/** Só no servidor de desenvolvimento: `localStorage["wordquest.pushGatePreview"]="1"` mostra a tela no navegador. */
const preview = () => {
  try {
    return (
      import.meta.env.DEV &&
      localStorage.getItem("wordquest.pushGatePreview") === "1"
    );
  } catch {
    return false;
  }
};

/** Já jogou algum duelo (com pessoa ou com o rival do jogo)? O 1º duelo da vida não é barrado. */
function playedDuel() {
  const p = usePlayer.getState().player;
  return (
    Object.keys(p.botRooms ?? {}).length > 0 ||
    (p.onlineMatches?.length ?? 0) > 0
  );
}

/** A permissão bloqueia este duelo? (false fora do Android, com a permissão dada ou a trava desligada) */
export async function duelPushBlocked(exemptFirst = false): Promise<boolean> {
  if (!pushGateEnabled()) return false;
  if (exemptFirst && !playedDuel()) return false;
  if (preview()) return true;
  const state = await pushState();
  return state === "prompt" || state === "denied";
}

export function DuelPushGate({
  from,
  onReady,
  onBot,
  onBack,
}: {
  /** Onde o jogador estava (medição): busca, criar, entrar, construtor. */
  from: string;
  onReady: () => void;
  /** Jogar contra o computador no lugar (busca, criar sala, Construtor). */
  onBot?: () => void;
  /** Sem a opção do computador (sala de amigo): volta. */
  onBack?: () => void;
}) {
  const t = TEXT[lang()] ?? TEXT.pt;
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void pushState().then((s) => {
      if (!alive) return;
      setDenied(s === "denied");
      track("duel_push_gate_shown", { from, state: s });
    });
    return () => {
      alive = false;
    };
  }, [from]);
  const allow = async () => {
    setBusy(true);
    const ok = await askDuelPush(from);
    setBusy(false);
    track("duel_push_gate_choice", {
      from,
      choice: denied ? "retry" : "allow",
      granted: ok,
    });
    if (ok) onReady();
    else setDenied(true);
  };
  const other = (choice: "bot" | "back", go?: () => void) => () => {
    track("duel_push_gate_choice", { from, choice, granted: false });
    go?.();
  };
  return (
    <section className="online-card duel-push-gate" aria-live="polite">
      <BellRing size={44} aria-hidden="true" className="duel-push-gate-icon" />
      <h2>{denied ? t.deniedTitle : t.title}</h2>
      <p>{denied ? t.denied : t.body}</p>
      <button
        type="button"
        className="button primary"
        disabled={busy}
        onClick={() => void allow()}
      >
        <BellRing size={20} aria-hidden="true" /> {denied ? t.retry : t.allow}
      </button>
      {onBot ? (
        <button type="button" className="button" onClick={other("bot", onBot)}>
          <Bot size={20} aria-hidden="true" /> {t.bot}
        </button>
      ) : (
        <button
          type="button"
          className="button"
          onClick={other("back", onBack)}
        >
          {t.back}
        </button>
      )}
    </section>
  );
}

/**
 * Rota do duelo por turnos (busca, nova sala, busca do Construtor) com a trava na frente: só mostra
 * `children` depois que os avisos estão ligados. `bot`: rota para jogar contra o computador.
 */
export function DuelPushRoute({
  from,
  bot,
  exemptFirst = false,
  children,
}: {
  from: string;
  bot: string;
  /** O 1º duelo da vida passa sem a trava (quem acabou de instalar quer jogar agora). */
  exemptFirst?: boolean;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  // Fora do app Android (web, testes) ou com a trava desligada: abre já, sem esperar a checagem.
  const [state, setState] = useState<"checking" | "open" | "blocked">(() =>
    (pushSupported() || preview()) && pushGateEnabled() ? "checking" : "open",
  );
  useEffect(() => {
    if (state !== "checking") return;
    let alive = true;
    void duelPushBlocked(exemptFirst)
      .catch(() => false)
      .then((b) => alive && setState(b ? "blocked" : "open"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exemptFirst]);
  if (state === "checking") return null;
  if (state === "open") return <>{children}</>;
  return (
    <DuelPushGate
      from={from}
      onReady={() => setState("open")}
      onBot={() => navigate(bot, { replace: true })}
    />
  );
}
