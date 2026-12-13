/**
 * Casual do Construtor: contra um rival do jogo ou praticando sozinho, com tabuleiro, peças,
 * dificuldade e relógio escolhidos. Sem liga e sem XP de liga: só diversão (e o recorde pessoal).
 */
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import {
  BOARD_SIZES,
  BOT_LEVELS,
  MAX_BOARD_FILL,
  PRESETS,
} from "../../game/builder/config";
import { validateConfig } from "../../game/builder/config";
import type { BotLevel, BuilderLang, PresetId } from "../../game/builder/types";
import { OPPONENTS } from "../../game/opponents";
import { avatarOf } from "../../game/avatars";
import { OpponentAvatar } from "../../components/OpponentAvatar";
import { lang as currentLang } from "../../i18n";
import { BT } from "../../i18n/builder";
import { usePlayer } from "../../stores/player";
import { builderEnabled } from "../../services/featureFlags";
import { track } from "../../services/telemetry";
import { builderStarted } from "./builderTelemetry";
import { casualConfig, customGame, gamePath, saveGame } from "./localGames";
import { DictionaryGate } from "./DictionaryGate";
import { useTutorialGate } from "./tutorialGate";
import { useBuilderDictionary } from "./useBuilderDictionary";

const TILE_CHOICES: Record<number, number[]> = {
  7: [24, 30],
  9: [40, 50, 64],
};
/** Rival do jogo para cada dificuldade (os mesmos personagens da Aventura). */
const RIVAL_LEVEL: Record<BotLevel, string> = {
  iniciante: "facil",
  facil: "facil",
  intermediario: "medio",
  dificil: "dificil",
  especialista: "dificil",
};

export function BuilderSetup() {
  const lang = currentLang() as BuilderLang;
  const player = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  const navigate = useNavigate();
  const { status, retry } = useBuilderDictionary(lang);
  const [solo, setSolo] = useState(false);
  const [size, setSize] = useState(9);
  const [tiles, setTiles] = useState(40);
  const [level, setLevel] = useState<BotLevel>("facil");
  const [timer, setTimer] = useState(false);
  const gate = useTutorialGate();
  if (!builderEnabled()) return <Navigate to="/casual" replace />;
  if (gate) return gate;
  const choices = TILE_CHOICES[size];
  const total = choices.includes(tiles) ? tiles : choices[0];
  const preset: PresetId =
    size <= 7
      ? "rapida"
      : total <= 40
        ? "facil"
        : total <= 50
          ? "normal"
          : "avancada";
  const config = casualConfig(lang, {
    solo,
    preset,
    boardSize: size,
    totalTiles: total,
    difficulty: level,
    timer,
  });
  const problems = validateConfig(config);
  const rival = (() => {
    const pool = OPPONENTS.filter((o) => o.level === RIVAL_LEVEL[level]);
    return pool[(size + total) % Math.max(1, pool.length)] ?? OPPONENTS[0];
  })();
  const start = () => {
    if (status.state !== "ready" || problems.length) return;
    const key = `${solo ? "solo" : "casual"}:${Date.now()}`;
    const game = customGame(
      solo ? "solo" : "casual",
      { ...config, connectHints: level === "iniciante" || level === "facil" },
      status.dict.version,
      {
        opponent: solo ? undefined : rival.id,
        preset,
      },
    );
    update((p) => saveGame(p, key, game));
    track("builder_setup", { solo, size, tiles: total, level, timer });
    builderStarted({ kind: game.kind, size, tiles: total });
    navigate(gamePath(key));
  };
  if (status.state !== "ready")
    return <DictionaryGate status={status} onRetry={retry} />;
  return (
    <>
      <div className="page-heading">
        <span className="eyebrow">{BT.modeBadge}</span>
        <h1>{BT.setupTitle}</h1>
      </div>
      <section
        className="online-card online-setup wb-setup"
        aria-label={BT.setupTitle}
      >
        <div className="online-versus" aria-hidden="true">
          <span>
            <OpponentAvatar opponent={avatarOf(player.avatar)} size={60} />
            <b>{player.name.trim() || "—"}</b>
          </span>
          {!solo && (
            <>
              <i>VS</i>
              <span>
                <OpponentAvatar opponent={rival} size={60} />
                <b>{rival.name}</b>
              </span>
            </>
          )}
        </div>
        <Choice
          label=""
          options={[
            [false, BT.vsBot],
            [true, BT.solo],
          ]}
          value={solo}
          onChange={setSolo}
        />
        <Choice
          label={BT.boardSize}
          options={BOARD_SIZES.map((n) => [n, `${n}×${n}`] as [number, string])}
          value={size}
          onChange={(n) => {
            setSize(n);
            setTiles(TILE_CHOICES[n][Math.floor(TILE_CHOICES[n].length / 2)]);
          }}
        />
        <Choice
          label={BT.tiles}
          options={choices
            .filter((n) => n <= size * size * MAX_BOARD_FILL)
            .map((n) => [n, String(n)] as [number, string])}
          value={total}
          onChange={setTiles}
        />
        {!solo && (
          <Choice
            label={BT.difficulty}
            options={BOT_LEVELS.map(
              (l) => [l, BT.levels[l]] as [BotLevel, string],
            )}
            value={level}
            onChange={setLevel}
          />
        )}
        <label className="wb-toggle">
          <input
            type="checkbox"
            checked={timer}
            onChange={(e) => setTimer(e.target.checked)}
          />
          <span>{BT.timer}</span>
        </label>
        <button
          type="button"
          className="button primary"
          disabled={problems.length > 0}
          onClick={start}
        >
          {BT.start}
        </button>
        <Link
          className="button wb-tutorial-link"
          to={`${gamePath("tutorial")}?depois=${encodeURIComponent("/construtor")}`}
          onClick={() => replayTutorial(update)}
        >
          <GraduationCap size={18} aria-hidden="true" /> {BT.tutorialAgain}
        </Link>
      </section>
      <p className="online-hint">{PRESETS[preset] ? BT.casualText : ""}</p>
    </>
  );
}

/** Rever o tutorial: apaga a partida dele, para começar do zero. */
export function replayTutorial(
  update: ReturnType<typeof usePlayer.getState>["update"],
) {
  update((p) => {
    const games = { ...p.builderGames };
    delete games.tutorial;
    return { ...p, builderGames: games };
  });
}

function Choice<T extends string | number | boolean>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="wb-choice">
      {label && <h2>{label}</h2>}
      <div role="radiogroup" aria-label={label || undefined}>
        {options.map(([v, text]) => (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={v === value}
            className={v === value ? "selected" : ""}
            onClick={() => onChange(v)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
