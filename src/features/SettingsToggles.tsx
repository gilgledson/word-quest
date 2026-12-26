/**
 * Chaves dos ajustes do jogo (som, música, vibração, animações, Assistente, contraste, lembrete e
 * relógio). Ficam na aba Ajustes do Perfil e na folha que a engrenagem abre durante a partida.
 */
import {
  Volume2,
  Music,
  Vibrate,
  Activity,
  Lightbulb,
  Hand,
  Contrast,
  BellRing,
  Timer,
} from "lucide-react";
import { usePlayer } from "../stores/player";
import { profileT } from "../i18n/screens";
import { buzz } from "../services/haptics";
import { track } from "../services/telemetry";
import { reportAssistant } from "./puzzle/AssistantToggle";
import {
  askReminderPermission,
  remindersSupported,
} from "../services/reminders";

export function SettingsToggles() {
  const { player: p, update } = usePlayer();
  return (
    <>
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
    </>
  );
}
