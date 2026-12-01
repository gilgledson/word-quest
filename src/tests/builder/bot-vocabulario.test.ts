/** O bot só joga palavras comuns da língua da partida; abreviações não valem nem para o jogador. */
import { describe, expect, it } from "vitest";
import { botValidator, botWordList } from "../../game/builder/botVocab";
import { chooseBotAction } from "../../game/builder/bot";
import { makeConfig } from "../../game/builder/config";
import { createGame, exchange, pass, play } from "../../game/builder/game";
import { seeded } from "../../game/builder/rng";
import type { BuilderLang } from "../../game/builder/types";
import pt from "../../data/builder/bot-words-pt.json";
import es from "../../data/builder/bot-words-es.json";
import en from "../../data/builder/bot-words-en.json";
import { realDict } from "./helpers";

const BASE: Record<BuilderLang, string[]> = { pt, es, en };

describe.each(["pt", "es", "en"] as const)(
  "vocabulário do bot (%s)",
  (lang) => {
    const full = realDict(lang);

    it.skipIf(!full)(
      "só palavras comuns, todas aceitas pelo dicionário completo",
      () => {
        const words = botWordList(lang, BASE[lang], full!);
        expect(words.length).toBeGreaterThan(2000);
        for (const w of words) expect(full!.has(w), w).toBe(true);
        if (lang === "pt") {
          for (const w of ["FEV", "AIANTE", "GELE", "ADJ"])
            expect(words.includes(w), w).toBe(false);
          for (const w of ["CASA", "CASAS", "AMOR", "DE", "UM"])
            expect(words.includes(w), w).toBe(true);
        }
      },
    );

    it.skipIf(!full)(
      "em partidas inteiras, toda palavra que o bot forma é do vocabulário comum",
      () => {
        const words = botWordList(lang, BASE[lang], full!);
        const known = new Set(words);
        const bot = botValidator(words, full!.version);
        for (let g = 0; g < 4; g++) {
          let s = createGame(
            makeConfig(g % 2 ? "normal" : "rapida", { lang }),
            `${lang}-voc-${g}`,
            full!.version,
          );
          const rand = seeded(`${lang}-${g}`, "bot");
          let plays = 0;
          for (let i = 0; i < 200 && s.status === "playing"; i++) {
            const p = s.turn;
            const act = chooseBotAction(
              {
                board: s.board,
                rack: s.racks[p],
                bagCount: s.bag.length,
                config: s.config,
              },
              bot,
              rand,
            );
            const r =
              act.kind === "play"
                ? play(s, p, act.placements, full!, { dict: full! })
                : act.kind === "exchange"
                  ? exchange(s, p, act.tileIds, { dict: full! })
                  : pass(s, p, { dict: full! });
            expect(r.ok).toBe(true);
            if (!r.ok) break;
            if (act.kind === "play") {
              plays++;
              for (const w of r.analysis!.words)
                expect(known.has(w.text), `${lang}: ${w.text}`).toBe(true);
            }
            s = r.state;
          }
          expect(plays).toBeGreaterThan(2);
        }
      },
      60_000,
    );
  },
);

describe("dicionário do jogador (pt)", () => {
  const full = realDict("pt");
  it.skipIf(!full)(
    "abreviações e siglas sem vogal não valem; palavras de verdade sim",
    () => {
      for (const w of ["FEV", "JAN", "SEG", "ADJ", "ABR", "KM", "CM"])
        expect(full!.has(w), w).toBe(false);
      for (const w of ["CASA", "GELO", "FEVEREIRO", "JANELA"])
        expect(full!.has(w), w).toBe(true);
    },
  );
});
