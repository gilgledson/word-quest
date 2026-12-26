import { afterAll, beforeAll, describe, expect, it } from "vitest";
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { setLang } from "../i18n";
import * as fr from "../data/fr";
import * as es from "../data/es";
import * as en from "../data/en";
import {
  bundledCatalog,
  casualThemes,
  dailyPuzzle,
  levels,
  maps,
} from "../data/catalog";
import { opponentById, OPPONENT_BY_LEVEL } from "../game/opponents";
import {
  BUNDLED_CONTENT,
  contentPath,
  resetContent,
  startContent,
} from "../content/content";
import { validateContent } from "../content/validate";
import { PuzzleValidator } from "../game/crossword-engine";
import { finishesForFree } from "./solve";

const grids = () => [
  ...fr.catalog.levels,
  ...fr.catalog.levels.flatMap((l) =>
    (fr.catalog.variants[l.id] ?? []).map((words) => ({ ...l, words })),
  ),
  ...fr.catalog.casual.flatMap((t) => t.puzzles),
];

/** Conteúdo próprio do francês: entra no lugar do português quando o jogo está em francês. */
describe("conteúdo em francês", () => {
  beforeAll(async () => {
    setLang("fr");
    await startContent();
  });
  afterAll(() => {
    setLang("pt");
    resetContent();
  });

  it("põe em uso as fases, os mapas, os temas e os rivais do francês", () => {
    expect(levels).toHaveLength(50);
    expect(levels[0].id).toBe("bourg-1");
    expect(maps.map((m) => m.nome)).toContain("Bourg des Lettres");
    expect(casualThemes.map((t) => t.nome)).toContain("Animaux");
    expect(opponentById("bolota")?.name).toBe("Noisette");
    expect(OPPONENT_BY_LEVEL[25]).toBe("polvo");
    expect(dailyPuzzle("2026-11-24").world).toMatch(
      /bourg|foret|dunes|royaume|iles|sommets|cratere|abysses|nuages|etoiles/,
    );
  });

  it("os ids não se misturam com os dos outros idiomas", () => {
    const ids = (c: typeof bundledCatalog) => [
      ...c.levels.map((l) => l.id),
      ...c.casual.flatMap((t) => t.puzzles.map((p) => p.id)),
    ];
    const others = new Set([
      ...ids(bundledCatalog),
      ...ids(en.catalog),
      ...ids(es.catalog),
    ]);
    expect(ids(fr.catalog).filter((id) => others.has(id))).toEqual([]);
    const worlds = new Set(
      [bundledCatalog, en.catalog, es.catalog].flatMap((c) =>
        c.worlds.map((w) => w.id),
      ),
    );
    expect(fr.catalog.worlds.filter((w) => worlds.has(w.id))).toEqual([]);
    const themes = new Set(
      [bundledCatalog, en.catalog, es.catalog].flatMap((c) =>
        c.casual.map((t) => t.id),
      ),
    );
    expect(fr.catalog.casual.filter((t) => themes.has(t.id))).toEqual([]);
  });

  it("passa na mesma validação do conteúdo baixado", () => {
    expect(
      validateContent({
        ...BUNDLED_CONTENT,
        version: 1, // como numa publicação em content-fr
        catalog: fr.catalog,
        cast: fr.cast,
      }),
    ).toEqual([]);
  });

  it("cada fase, variante e grade do Détente chega ao fim só com ações gratuitas", () => {
    for (const p of fr.catalog.levels)
      expect(PuzzleValidator.validateCatalog(p), p.id).toEqual([]);
    for (const p of grids()) expect(finishesForFree(p), p.id).toBe(true);
  });

  it("só letras de A a Z (acentos, Ç e Œ saem das respostas)", () => {
    const answers = grids().flatMap((p) => p.words.map((w) => w.answer));
    expect(answers.every((a) => /^[A-Z]+$/.test(a))).toBe(true);
  });

  it("nenhuma resposta está na lista de bloqueio do francês", () => {
    const blocked = new Set(
      readFileSync("scripts/data/fr/bloqueadas.txt", "utf8")
        .split("\n")
        .map((l) => l.replace(/#.*/, "").trim())
        .filter(Boolean),
    );
    const bad = grids().flatMap((p) =>
      p.words.filter((w) => blocked.has(w.answer)).map((w) => w.answer),
    );
    expect(bad).toEqual([]);
  });

  it("os temas do Détente usam a arte que já vem no app", () => {
    expect(fr.catalog.casual).toHaveLength(8);
    for (const t of fr.catalog.casual) expect(t.art).toMatch(/^\/art\/temas\//);
  });

  it("publica em content-fr", () => {
    expect(contentPath("fr")).toBe("content-fr");
  });
});
