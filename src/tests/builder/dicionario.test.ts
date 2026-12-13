/** DAWG e dicionários reais do Construtor. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALPHABET, buildDawg, Dawg } from "../../game/builder/dawg";
import { normalizeWord } from "../../game/builder/dictionary";
import { compile, FILES } from "../../../scripts/build-functions-builder.mjs";
import { realDict } from "./helpers";

describe("DAWG", () => {
  it("aceita exatamente as palavras da lista (todas as sequências de até 4 letras)", () => {
    const words = [
      "AS",
      "ASA",
      "ASAS",
      "CASA",
      "CASAS",
      "SACA",
      "SAS",
      "CA",
      "AC",
    ].sort();
    const d = new Dawg(buildDawg(words));
    const letters = "ACS";
    const all: string[] = [];
    const grow = (p: string) => {
      if (p) all.push(p);
      if (p.length < 5) for (const l of letters) grow(p + l);
    };
    grow("");
    for (const w of all) expect(d.has(w), w).toBe(words.includes(w));
  });

  it("guarda o Ñ como letra própria", () => {
    const d = new Dawg(buildDawg(["AÑO", "ANO"].sort()));
    expect(d.has("AÑO")).toBe(true);
    expect(d.has("ANO")).toBe(true);
    expect(d.has("AÑ")).toBe(false);
    expect(ALPHABET).toContain("Ñ");
  });

  it("normaliza acentos e cedilha, mantendo o Ñ", () => {
    expect(normalizeWord("Coração")).toBe("CORACAO");
    expect(normalizeWord("pão")).toBe("PAO");
    expect(normalizeWord("año")).toBe("AÑO");
    expect(normalizeWord("Pingüino")).toBe("PINGUINO");
  });

  it("recusa lista fora de ordem", () => {
    expect(() => buildDawg(["B", "A"])).toThrow();
  });
});

describe("cópia do motor para as Functions", () => {
  it("functions/builder está em dia com src/game/builder", () => {
    for (const name of FILES) {
      const file = path.join("functions", "builder", `${name}.js`);
      expect(
        fs.readFileSync(file, "utf8"),
        `${file}: rode node scripts/build-functions-builder.mjs`,
      ).toBe(compile(name));
    }
  });
});

describe.each([
  [
    "pt",
    [
      "casa",
      "amor",
      "girassol",
      "flores",
      "cantávamos",
      "coração",
      "rato",
      "mares",
    ],
    ["xyz", "casax", "portugal", "cpf", "onu", "cs", "sl"],
  ],
  [
    "es",
    ["casa", "año", "niño", "perros", "cantábamos", "corazón"],
    ["xyz", "casax", "madrid"],
  ],
  [
    "en",
    ["house", "love", "running", "zebras", "quiz"],
    ["xyz", "housex", "london"],
  ],
] as const)("dicionário real (%s)", (lang, yes, no) => {
  const d = realDict(lang);
  it.skipIf(!d)(
    "aceita palavras comuns, flexões e recusa nomes próprios e lixo",
    () => {
      for (const w of yes) expect(d!.has(w), w).toBe(true);
      for (const w of no) expect(d!.has(w), w).toBe(false);
    },
  );
});
