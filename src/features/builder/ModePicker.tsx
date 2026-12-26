/**
 * Escolha da modalidade do duelo: o bottom sheet do "Jogar agora" (Palavras Cruzadas ou Construtor
 * com o tipo de partida) e o seletor do desafio direto a um amigo/rival da liga.
 */
import { useState } from "react";
import { motion } from "motion/react";
import { useNavigate } from "react-router-dom";
import { Blocks, Grid3x3 } from "lucide-react";
import { ONLINE_PRESETS, PRESETS } from "../../game/builder/config";
import type { PresetId } from "../../game/builder/types";
import { withMatch } from "../../game/online";
import { serverLang } from "../../i18n";
import { BT } from "../../i18n/builder";
import { inviteBuilderGame } from "../../services/builderOnline";
import { track } from "../../services/telemetry";
import { usePlayer } from "../../stores/player";
import { useTutorialGate } from "./tutorialGate";

function PresetChips({
  value,
  onChange,
}: {
  value: PresetId;
  onChange: (p: PresetId) => void;
}) {
  return (
    <div className="wb-choice">
      <h2>{BT.matchType}</h2>
      <div role="radiogroup" aria-label={BT.matchType}>
        {ONLINE_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={value === p}
            className={value === p ? "selected" : ""}
            onClick={() => onChange(p)}
          >
            {BT.presets[p]}{" "}
            <small>· {BT.presetTiles(PRESETS[p].totalTiles ?? 0)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Bottom sheet do "Jogar agora": as duas modalidades, cada uma com o próprio botão. */
export function ModeSheet({
  onClose,
  animated,
}: {
  onClose: () => void;
  animated: boolean;
}) {
  const navigate = useNavigate();
  const [preset, setPreset] = useState<PresetId>("rapida");
  return (
    <div className="swap-backdrop mode-sheet-backdrop" onClick={onClose}>
      <motion.div
        className="mode-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={BT.chooseMode}
        initial={animated ? { y: 80, opacity: 0 } : false}
        animate={{ y: 0, opacity: 1 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{BT.chooseMode}</h2>
        <section className="mode-option">
          <Grid3x3 aria-hidden="true" />
          <div>
            <b>{BT.classic}</b>
            <p>{BT.classicText}</p>
          </div>
          <button
            type="button"
            className="button primary"
            onClick={() => {
              track("duel_mode", { mode: "classic" });
              navigate("/online/procurar");
            }}
          >
            {BT.classicPlay}
          </button>
        </section>
        <section className="mode-option builder">
          <Blocks aria-hidden="true" />
          <div>
            <b>{BT.mode}</b>
            <p>{BT.builderText}</p>
          </div>
          <PresetChips value={preset} onChange={setPreset} />
          <button
            type="button"
            className="button primary"
            onClick={() => {
              track("duel_mode", { mode: "builder", preset });
              navigate(`/construtor/online/buscar?tipo=${preset}`);
            }}
          >
            {BT.builderPlay}
          </button>
        </section>
      </motion.div>
    </div>
  );
}

/** Desafio direto em modo Construtor (perfil, amigos, rivais da liga). */
export function BuilderChallenge({
  invite,
}: {
  invite: { uid: string; name: string };
}) {
  const navigate = useNavigate();
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const [preset, setPreset] = useState<PresetId>("rapida");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // primeira vez no Construtor: tutorial antes de desafiar (e volta com o modo já escolhido)
  const gate = useTutorialGate({ modo: "construtor" });
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      const code = await inviteBuilderGame(
        serverLang(),
        preset,
        { name: player.name, avatar: player.avatar, frame: player.frame },
        invite,
      );
      update((p) => withMatch(p, code));
      track("challenge_sent", { mode: "builder", preset });
      navigate(`/construtor/online/${code}`, { replace: true });
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      setError(
        msg.includes("rival_outdated") ? BT.rivalOutdated : BT.dictError,
      );
    } finally {
      setBusy(false);
    }
  };
  if (gate) return gate;
  return (
    <section className="online-card online-setup wb-setup" aria-label={BT.mode}>
      <p>{BT.builderText}</p>
      <PresetChips value={preset} onChange={setPreset} />
      {error && (
        <p className="online-error" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="button primary"
        disabled={busy}
        onClick={() => void send()}
      >
        {BT.challengeSend(invite.name)}
      </button>
    </section>
  );
}

/** Seletor compacto de modalidade (desafio direto). */
export function ModeTabs({
  builder,
  onChange,
}: {
  builder: boolean;
  onChange: (b: boolean) => void;
}) {
  return (
    <div className="track-switch" role="tablist" aria-label={BT.chooseMode}>
      {[false, true].map((b) => (
        <button
          key={String(b)}
          type="button"
          role="tab"
          aria-selected={builder === b}
          className={builder === b ? "selected" : ""}
          onClick={() => onChange(b)}
        >
          {b ? BT.mode : BT.classic}
        </button>
      ))}
    </div>
  );
}
