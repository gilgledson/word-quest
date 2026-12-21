import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { levels, maps, worldLevels, type WorldMapInfo } from "../data/catalog";
import type { Puzzle } from "../game/crossword-engine";
import { wordsFoundCount } from "../game/chest";
import { usePlayer } from "../stores/player";
import { ChestHint, HomeChest } from "./HomeChest";
import { homeT as t } from "../i18n/screens";
import { BT } from "../i18n/builder";
import { builderEnabled } from "../services/featureFlags";
import { builderProgress } from "../game/builder/adventure";
import { BuilderChest } from "./builder/BuilderChest";
import { BuilderTilesIcon } from "./builder/BuilderPromo";
import { track } from "../services/telemetry";
import { BookHomeButton } from "./book/BookEntry";
import { towerT } from "../i18n/tower";
import { currentFloor } from "../game/tower";

export type StepState = "done" | "current" | "pending";
export interface WorldProgress {
  world: WorldMapInfo;
  /** Posição do mundo no mapa (1 = o primeiro). */
  number: number;
  /** As fases do mundo, cada uma com o estado na trilha. */
  steps: { level: Puzzle; state: StepState }[];
  /** A fase que o botão abre; `undefined` quando a Aventura inteira está vencida. */
  next?: Puzzle;
  /** Fases vencidas na Aventura toda. */
  wins: number;
  total: number;
}

/**
 * Onde o jogador está na Aventura: o mundo da primeira fase ainda não vencida e a trilha das fases
 * desse mundo (vencida, a de agora e as que faltam). Com tudo vencido, fica o último mundo completo.
 */
export function worldProgress(stars: Record<string, number>): WorldProgress {
  const next = levels.find((l) => !stars[l.id]);
  const world =
    maps.find((m) => m.id === (next ?? levels.at(-1))?.world) ?? maps[0];
  return {
    world,
    number: maps.indexOf(world) + 1,
    steps: worldLevels(world.id).map((level) => ({
      level,
      state: stars[level.id]
        ? "done"
        : level.id === next?.id
          ? "current"
          : "pending",
    })),
    next,
    wins: levels.filter((l) => stars[l.id]).length,
    total: levels.length,
  };
}

/**
 * Cena de cada mundo no card (geradas no ChatGPT no estilo da Vila: docs/referencias/mundos/). Um
 * mundo novo vindo do conteúdo, sem cena própria, usa a arte do mapa dele.
 */
const WORLD_SCENES: Record<string, { src: string; focus?: string }> = {
  // Cena própria (o fundo da tela inicial já é a Vila de village-approved-v1.webp).
  vila: { src: "/art/mundos/vila.webp", focus: "50% 42%" },
  floresta: { src: "/art/mundos/floresta.webp" },
  // Pirâmides e domos ficam mais no alto da arte: o recorte sobe para mostrá-los.
  deserto: { src: "/art/mundos/deserto.webp", focus: "50% 14%" },
  reino: { src: "/art/mundos/reino.webp", focus: "50% 12%" },
  ilhas: { src: "/art/mundos/ilhas.webp", focus: "50% 22%" },
  // Espanhol: os mesmos mundos, com ids próprios (o progresso de cada idioma fica separado).
  aldea: { src: "/art/mundos/vila.webp", focus: "50% 42%" },
  bosque: { src: "/art/mundos/floresta.webp" },
  desierto: { src: "/art/mundos/deserto.webp", focus: "50% 14%" },
  castillo: { src: "/art/mundos/reino.webp", focus: "50% 12%" },
  islas: { src: "/art/mundos/ilhas.webp", focus: "50% 22%" },
  // Mundos 6 a 10 (fases 26 a 50; plano: docs/planos/mundos-6-a-10.md).
  montanhas: { src: "/art/mundos/montanhas.webp" },
  vulcao: { src: "/art/mundos/vulcao.webp" },
  oceano: { src: "/art/mundos/oceano.webp" },
  nuvens: { src: "/art/mundos/nuvens.webp" },
  estrelas: { src: "/art/mundos/estrelas.webp" },
  montanas: { src: "/art/mundos/montanhas.webp" },
  volcan: { src: "/art/mundos/vulcao.webp" },
  mar: { src: "/art/mundos/oceano.webp" },
  nubes: { src: "/art/mundos/nuvens.webp" },
  estrellas: { src: "/art/mundos/estrelas.webp" },
  // Inglês: os mesmos mundos, com ids próprios.
  village: { src: "/art/mundos/vila.webp", focus: "50% 42%" },
  forest: { src: "/art/mundos/floresta.webp" },
  desert: { src: "/art/mundos/deserto.webp", focus: "50% 14%" },
  kingdom: { src: "/art/mundos/reino.webp", focus: "50% 12%" },
  islands: { src: "/art/mundos/ilhas.webp", focus: "50% 22%" },
  peaks: { src: "/art/mundos/montanhas.webp" },
  volcano: { src: "/art/mundos/vulcao.webp" },
  ocean: { src: "/art/mundos/oceano.webp" },
  clouds: { src: "/art/mundos/nuvens.webp" },
  stars: { src: "/art/mundos/estrelas.webp" },
};
export const worldArt = (w: Pick<WorldMapInfo, "id" | "art">) =>
  WORLD_SCENES[w.id] ?? { src: w.art };

/**
 * Card principal da tela inicial (referência: docs/referencias/home-redesign-chatgpt.webp): a arte do
 * mundo atual (toque abre o mapa), o nome, a trilha das fases do mundo com o baú no fim, o total da
 * Aventura e o botão que continua de onde parou.
 */
/** `primary`: o botão do card é o principal da tela (amarelo); sem ele, fica discreto. */
export function WorldCard({ primary = false }: { primary?: boolean }) {
  const p = usePlayer((s) => s.player);
  const update = usePlayer((s) => s.update);
  // Trilha escolhida (salva no jogador). Com o Construtor desligado, só a de palavras cruzadas.
  const builder = builderEnabled() && p.adventureMode === "builder";
  const toggle = builderEnabled() ? (
    <div className="track-switch" role="tablist" aria-label={t.trail}>
      {(["crossword", "builder"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          role="tab"
          aria-selected={(mode === "builder") === builder}
          aria-label={mode === "builder" ? BT.mode : BT.classic}
          className={(mode === "builder") === builder ? "selected" : ""}
          onClick={() => {
            if ((mode === "builder") === builder) return;
            track("adventure_track", {
              mode,
              fresh: mode === "builder" && !p.builderStats?.played,
            });
            update((q) => ({ ...q, adventureMode: mode }));
          }}
        >
          {mode === "builder" ? BT.modeShort : BT.classic}
          {mode === "builder" && !p.builderStats?.played && (
            <em className="builder-new-tag corner">{BT.newTag}</em>
          )}
        </button>
      ))}
    </div>
  ) : null;
  if (builder) return <BuilderWorldCard toggle={toggle} />;
  const progress = worldProgress(p.stars);
  const { world, number, steps, next, wins, total } = progress;
  // Aventura inteira vencida: o card vira a entrada da Torre das Palavras.
  if (!next && total > 0 && wins === total) return <TowerCard />;
  const words = wordsFoundCount(p.wordsFound);
  const art = worldArt(world);
  const position = next ? steps.findIndex((s) => s.level.id === next.id) : -1;
  // Partida da próxima fase já começada (há letras confirmadas) e ainda sem resultado.
  const started =
    !!next &&
    Object.entries(p.sessions).some(
      ([key, s]) =>
        key.startsWith(`vs:${next.id}:`) && !s.claimed && s.locked?.length > 0,
    );
  // O botão diz o que o toque faz: quem nunca jogou não tem o que "continuar".
  const action = !next
    ? t.reviewMap
    : started
      ? t.resumeMatch
      : wins === 0
        ? t.playFirst
        : t.continueAdventure;
  // Sem o mapa das fases: tudo no card leva direto à fase (com a Aventura vencida, à primeira
  // fase do último mundo, para jogar de novo).
  const playTo = `/play/${(next ?? steps[0]?.level ?? levels[0]).id}`;
  return (
    <section className="world-card" aria-labelledby="world-card-title">
      <BookHomeButton />
      <Link
        className="world-card-art"
        to={playTo}
        aria-label={t.seeMap(world.nome)}
      >
        <img
          src={art.src}
          style={art.focus ? { objectPosition: art.focus } : undefined}
          alt=""
          decoding="async"
        />
      </Link>
      <div className="world-card-body">
        {toggle}
        <span className="world-card-pill">
          <b>{t.worldPill(String(number).padStart(2, "0"))}</b>
        </span>
        <h2 id="world-card-title">{world.nome}</h2>
        <p className="world-card-step">
          {next
            ? t.stepOf(position + 1, steps.length)
            : wins === total
              ? t.adventureDone
              : t.worldDone}
        </p>
        <ol className="world-trail" aria-label={t.trail}>
          {steps.map(({ level, state }, i) => (
            <li
              key={level.id}
              className={`world-step ${state}`}
              aria-current={state === "current" ? "step" : undefined}
              aria-label={t.step(
                i + 1,
                state === "done"
                  ? t.stepDone
                  : state === "current"
                    ? t.stepCurrent
                    : t.stepPending,
              )}
            >
              {state === "done" ? (
                <Check strokeWidth={4} aria-hidden="true" />
              ) : (
                <span aria-hidden="true">{i + 1}</span>
              )}
            </li>
          ))}
          <li className="world-trail-chest">
            <HomeChest words={words} />
          </li>
        </ol>
        <p className="world-card-total">
          <span>{t.adventureTotal(wins, total)}</span>
          <ChestHint words={words} />
        </p>
        <Link
          className={`button continue-button ${primary ? "cta-main" : "cta-soft"}`}
          to={playTo}
        >
          {action} <ArrowRight size={24} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

/** O mesmo card, com a trilha do Construtor de Palavras (mundos e cenas iguais, progresso próprio). */
function BuilderWorldCard({ toggle }: { toggle: ReactNode }) {
  const p = usePlayer((s) => s.player);
  const { world, number, steps, next, wins, total } = builderProgress(
    p.builderStars,
  );
  if (!world) return null;
  const art = worldArt(world);
  const position = next ? steps.findIndex((s) => s.level.id === next.id) : -1;
  const started =
    !!next && p.builderGames?.[`adv:${next.id}`]?.state.status === "playing";
  // Quem nunca jogou o Construtor ainda não sabe o que ele é: o card explica e o botão convida.
  const fresh = wins === 0 && !started && !!next;
  const action = !next
    ? t.reviewMap
    : started
      ? t.resumeMatch
      : fresh
        ? BT.cardTry
        : t.continueAdventure;
  // Sem o mapa das fases: tudo no card leva direto à fase do Construtor.
  const target = next ?? steps[0]?.level;
  const playTo = target
    ? `/construtor/${encodeURIComponent(`adv:${target.id}`)}`
    : "/";
  return (
    <section
      className="world-card builder-track"
      aria-labelledby="world-card-title"
    >
      <Link
        className="world-card-art"
        to={playTo}
        aria-label={t.seeMap(world.nome)}
      >
        <img
          src={art.src}
          style={art.focus ? { objectPosition: art.focus } : undefined}
          alt=""
          decoding="async"
        />
        <span className="builder-track-badge">
          <BuilderTilesIcon size={52} />
        </span>
      </Link>
      <div className="world-card-body">
        {toggle}
        <span className="world-card-pill">
          <b>{BT.cardPill(String(number).padStart(2, "0"))}</b>
        </span>
        <h2 id="world-card-title">{world.nome}</h2>
        {fresh ? (
          <p className="builder-track-intro">{BT.cardIntro}</p>
        ) : (
          <p className="world-card-step">
            {next ? t.stepOf(position + 1, steps.length) : t.adventureDone}
          </p>
        )}
        <ol className="world-trail" aria-label={t.trail}>
          {steps.map(({ level, state }, i) => (
            <li
              key={level.id}
              className={`world-step ${state}`}
              aria-current={state === "current" ? "step" : undefined}
              aria-label={t.step(
                i + 1,
                state === "done"
                  ? t.stepDone
                  : state === "current"
                    ? t.stepCurrent
                    : t.stepPending,
              )}
            >
              {state === "done" ? (
                <Check strokeWidth={4} aria-hidden="true" />
              ) : (
                <span aria-hidden="true">{i + 1}</span>
              )}
            </li>
          ))}
          <li className="world-trail-chest">
            <BuilderChest />
          </li>
        </ol>
        <p className="world-card-total">
          <span>{t.adventureTotal(wins, total)}</span>
        </p>
        <Link className="button primary continue-button" to={playTo}>
          {action} <ArrowRight size={24} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

/** Card da tela inicial depois da Aventura: o andar atual da Torre das Palavras e o botão "Subir". */
function TowerCard() {
  const p = usePlayer((s) => s.player);
  const floor = currentFloor(p.tower);
  const words = wordsFoundCount(p.wordsFound);
  const last = maps.at(-1);
  const art = last ? worldArt(last) : undefined;
  return (
    <section
      className="world-card tower-card"
      aria-labelledby="world-card-title"
    >
      {art && (
        <Link className="world-card-art" to="/torre" aria-label={towerT.card}>
          <img
            src={art.src}
            style={art.focus ? { objectPosition: art.focus } : undefined}
            alt=""
            decoding="async"
          />
        </Link>
      )}
      <div className="world-card-body">
        <span className="world-card-pill">
          <b>{towerT.floor(floor).toUpperCase()}</b>
        </span>
        <h2 id="world-card-title">{towerT.card}</h2>
        <p className="world-card-step">{towerT.cardText(floor)}</p>
        <p className="world-card-total">
          <span>{t.adventureDone}</span>
          <ChestHint words={words} />
        </p>
        <Link className="button primary continue-button" to="/torre">
          {towerT.cardButton} <ArrowRight size={24} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
