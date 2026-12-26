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
import fr from "../../data/builder/bot-words-fr.json";
import { realDict } from "./helpers";

const BASE: Record<BuilderLang, string[]> = { pt, es, en, fr };

describe.each(["pt", "es", "en", "fr"] as const)(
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
      for (const w of ["FEV", "JAN", "ADJ", "ABR", "NOV", "SR", "KM", "CM"])
        expect(full!.has(w), w).toBe(false);
      for (const w of ["CASA", "GELO", "FEVEREIRO", "JANELA"])
        expect(full!.has(w), w).toBe(true);
    },
  );

  it.skipIf(!full)(
    "palavras curtas do dia a dia (acentuadas ou não) valem",
    () => {
      const short =
        "pé pés pá pás fé chá dó só já lá cá nó pó nu mãe pai sol sóis mar avó avô ré má mão pão céu véu ar ao as os de do da em no na um eu tu ele ela me te se lhe vê lê dá ri ir ser ter ver mel sal lua rio boi cão";
      for (const w of short.split(" ")) expect(full!.has(w), w).toBe(true);
    },
  );
});

describe("dicionário do jogador (es / en)", () => {
  it.skipIf(!realDict("es"))("espanhol: curtas comuns e Ñ", () => {
    const es = realDict("es")!;
    for (const w of "pie pan sol mar té fe yo tú él la el un ojo año niño mañana".split(
      " ",
    ))
      expect(es.has(w), w).toBe(true);
  });
  it.skipIf(!realDict("en"))("inglês: curtas comuns", () => {
    const en = realDict("en")!;
    for (const w of "be at in on it go do no so to up we am an as by me my of or ox".split(
      " ",
    ))
      expect(en.has(w), w).toBe(true);
  });
});

describe("palavras curtas estranhas não valem (fim da partida)", () => {
  const full = realDict("pt");
  it.skipIf(!full)("2 e 3 letras só da lista curada", () => {
    for (const w of [
      "ID",
      "IN",
      "NE",
      "AB",
      "AZ",
      "IIA",
      "CSI",
      "DPI",
      "AIE",
      "BRO",
    ])
      expect(full!.has(w), w).toBe(false);
    for (const w of ["DE", "NO", "UM", "PÉ", "VÓ", "MÃE", "SOL", "VOU", "TEM"])
      expect(full!.has(w), w).toBe(true);
  });

  it.skipIf(!full)(
    "tabuleiro real do moto g14 (13/12): só sobravam DE+ID e NE+IN → agora termina",
    async () => {
      const { nobodyCanPlay } = await import("../../game/builder/endgame");
      const { cellKey } = await import("../../game/builder/board");
      const { letterPoints } = await import("../../game/builder/config");
      const rows = [
        ".......",
        "....T..",
        "...SE..",
        "..FOI..",
        ".MOLAS.",
        "IA...E.",
        ".E.CURA",
      ];
      const s = createGame(
        makeConfig("rapida", { lang: "pt" }),
        "moto",
        full!.version,
      );
      let n = 0;
      const T = (letter: string) => ({
        id: `m${n++}`,
        letter,
        points: letterPoints("pt", letter),
      });
      s.board.tiles = {};
      rows.forEach((line, r) =>
        [...line].forEach(
          (ch, c) => ch !== "." && (s.board.tiles[cellKey(r, c)] = T(ch)),
        ),
      );
      s.racks = [[..."NDGP"].map(T), [T("B")]];
      s.bag = [];
      s.finalPhase = true;
      expect(nobodyCanPlay(s, full!, 1500)).toBe(true);
      const r = pass(s, 0, {
        dict: full!,
        nobodyCanPlay: (x) => nobodyCanPlay(x, full!, 1500),
      });
      expect(r.ok && r.state.status).toBe("finished");
      expect(r.ok && r.state.endReason).toBe("no_moves");
    },
  );
});
