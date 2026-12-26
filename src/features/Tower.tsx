import { useEffect, useRef, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Crown, Lock } from "lucide-react";
import { levels } from "../data/catalog";
import { loadTowerStock, useTowerStock } from "../data/tower";
import {
  chestCoins,
  currentFloor,
  floorSpec,
  newTower,
  towerId,
  towerOpponent,
  towerUnlocked,
} from "../game/tower";
import { OpponentAvatar } from "../components/OpponentAvatar";
import { shortName } from "../game/opponents";
import { OPPONENT_LEVELS } from "../game/opponent";
import { usePlayer } from "../stores/player";
import { track } from "../services/telemetry";
import { contentLang } from "../i18n";
import { towerT as t } from "../i18n/tower";
import "../app/styles/tower.css";

/** Andares mostrados acima do atual (os próximos, sumindo nas nuvens) e abaixo dele (os vencidos). */
const ABOVE = 2;
/** Rivais com desenho de corpo inteiro para a varanda (public/art/torre/rivais). */
const TOWER_BODIES = new Set([
  "bolota",
  "fagulha",
  "sabi",
  "raposo",
  "oraculo",
  "draco",
  "cuco",
  "musgo",
  "zefa",
  "lumen",
  "polvo",
  // Elenco por mundo (7/12/2026).
  "sapo",
  "camelo",
  "suricata",
  "lebre",
  "tartaruga",
  "papagaio",
  "pinguim",
  "cabra",
  "ieti",
  "salamandra",
  "golem",
  "cavalo",
  "baiacu",
  "baleia",
  "alpaca",
  "beijaflor",
  "grifo",
  "robo",
  "alien",
  "gato",
]);
const BELOW = 2;

/**
 * Tela da Torre das Palavras (/torre): a torre de pedra desenhada em peças (public/art/torre), uma
 * varanda por andar, com o número numa plaquinha na balaustrada (dourada no atual, verde nos
 * vencidos, de madeira nos próximos). Só a varanda do andar atual fica acesa, com o rival dentro;
 * os baús (a cada 5) ficam pendurados do lado e os chefes (a cada 10) ganham coroa. O andar mais
 * alto entra nas nuvens. Embaixo, o card do andar e o botão.
 */
export function Tower() {
  const { player, update } = usePlayer();
  const navigate = useNavigate();
  const stock = useTowerStock((s) => s.stock);
  useEffect(() => void loadTowerStock(contentLang()), []);
  const currentRef = useRef<HTMLLIElement>(null);
  const unlocked = towerUnlocked(player, levels.at(-1)?.id);
  const tower = player.tower;
  const floor = currentFloor(tower);
  const seed = tower?.seed ?? 0;
  const attempts = tower?.attempts ?? 0;
  const rival = towerOpponent(floor, attempts, seed);
  const spec = floorSpec(floor);
  const floors = Array.from(
    { length: ABOVE + 1 + Math.min(BELOW, floor - 1) },
    (_, i) => floor + ABOVE - i,
  );
  const play = () => {
    // A semente da ordem das grades nasce na primeira subida e não muda mais.
    if (!tower) update((p) => (p.tower ? p : { ...p, tower: newTower() }));
    navigate(`/play/${towerId(floor, attempts)}`);
  };
  useEffect(() => {
    if (unlocked) track("tower_view", { floor, best: tower?.best ?? 0 });
    currentRef.current?.scrollIntoView?.({ block: "center" });
    // Uma vez por visita.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!unlocked)
    return (
      // `tower-locked`: no menu lateral baixo os títulos de tela somem (wide.css), mas aqui o título é
      // a tela inteira; sem a classe a Torre bloqueada ficava em branco na web e no tablet deitados.
      <div className="page-heading tower-locked">
        <span className="eyebrow">{t.title}</span>
        <h1>
          <Lock aria-hidden="true" /> {t.title}
        </h1>
        <p>{t.locked}</p>
        <Link className="button" to="/">
          {t.back}
        </Link>
      </div>
    );
  return (
    <div className="tower-page">
      <header className="tower-heading">
        <h1>{t.title}</h1>
        {tower?.best ? (
          <p className="tower-best">{t.best(tower.best)}</p>
        ) : (
          <p className="tower-intro">{t.intro}</p>
        )}
      </header>
      <div className="tower-scene">
        <ol className="tower-stack" aria-label={t.title}>
          {floors.map((f, i) => {
            const state = f < floor ? "done" : f === floor ? "current" : "next";
            const boss = floorSpec(f).boss;
            const chest = chestCoins(f);
            return (
              <li
                key={f}
                ref={state === "current" ? currentRef : undefined}
                className={`tower-level ${state}${boss ? " boss" : ""}`}
                // Ordem das camadas por peça (o li não abre contexto próprio): cada trecho cobre o de
                // baixo no encaixe; o baú fica acima de tudo.
                style={{ "--z": (floors.length - i) * 3 } as CSSProperties}
                aria-current={state === "current" ? "step" : undefined}
                aria-label={`${t.floor(f)}${state === "done" ? ` · ${t.won}` : ""}${boss ? ` · ${t.boss}` : ""}${chest ? ` · ${t.chest(chest)}` : ""}`}
              >
                {/* Todo andar é uma varanda de pedra: só a do andar atual fica acesa (e tem o rival,
                    entre o fundo e o parapeito); o número vai numa plaquinha na balaustrada. */}
                <img
                  className="tower-piece"
                  src={
                    state === "current"
                      ? "/art/torre/varanda-acesa.webp"
                      : "/art/torre/varanda-fundo.webp"
                  }
                  alt=""
                  decoding="async"
                />
                {state === "current" &&
                  rival &&
                  (TOWER_BODIES.has(rival.id) ? (
                    <img
                      className="tower-rival-body"
                      src={`/art/torre/rivais/${rival.id}.webp`}
                      alt=""
                      decoding="async"
                    />
                  ) : (
                    <span className="tower-rival" aria-hidden="true">
                      <OpponentAvatar opponent={{ id: rival.id }} size={96} />
                    </span>
                  ))}
                <img
                  className="tower-rail"
                  src={
                    state === "current"
                      ? "/art/torre/varanda-parapeito-aceso.webp"
                      : "/art/torre/varanda-parapeito.webp"
                  }
                  alt=""
                  decoding="async"
                />
                <span className="tower-plaque" aria-hidden="true">
                  {boss && <Crown className="tower-plaque-crown" />}
                  <span className="tower-plaque-text">
                    <b>{f}</b>
                    {state === "done" && (
                      <Check className="tower-plaque-check" strokeWidth={4} />
                    )}
                  </span>
                </span>
                {/* A torre continua para cima: o andar mais alto da lista entra nas nuvens. */}
                {i === 0 && (
                  <img
                    className="tower-cloud"
                    src="/art/torre/nuvem.webp"
                    alt=""
                    decoding="async"
                  />
                )}
                {chest > 0 && (
                  <span className="tower-chest" aria-hidden="true">
                    <span className="tower-chest-rope" />
                    <span className="game-art art-chest" />
                    <span className="tower-chest-sign">{t.chest(chest)}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <img
          className="tower-base"
          src="/art/torre/base.webp"
          alt=""
          decoding="async"
        />
      </div>
      <section className="tower-panel" aria-label={t.floor(floor)}>
        <div className="tower-panel-info">
          {rival && (
            <OpponentAvatar
              opponent={{ id: rival.id }}
              size={52}
              className="tower-panel-face"
            />
          )}
          <div>
            <h2>
              {t.floor(floor)} · {t.sizeLabel(spec.size)}
              {spec.boss && (
                <span className="tower-boss-tag">
                  <Crown size={14} aria-hidden="true" /> {t.boss}
                </span>
              )}
            </h2>
            {rival && (
              <p className="tower-versus">
                {t.versus(
                  shortName(rival),
                  OPPONENT_LEVELS[spec.level].label.toLowerCase(),
                )}
              </p>
            )}
            {attempts > 0 && (
              <p className="tower-attempts">{t.attempts(attempts)}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          className="button primary continue-button tower-play-button"
          onClick={play}
          disabled={!stock}
        >
          {stock ? t.play(floor) : t.loading}
          <ArrowRight size={24} aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
