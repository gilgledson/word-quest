/** Validação bidirecional: todas as sequências horizontais e verticais afetadas por uma jogada. */
import { describe, expect, it } from "vitest";
import { analyzeMove, extractAffectedWords } from "../../game/builder/words";
import { cellKey } from "../../game/builder/board";
import { makeConfig } from "../../game/builder/config";
import { createGame, play } from "../../game/builder/game";
import { boardFrom, list, tile } from "./helpers";
import type { Placement, Tile } from "../../game/builder/types";

const cfg = { rackSize: 7, fullRackBonus: 30, minWordLength: 2 };
/** Monta a mão e as posições a partir de [letra, linha, coluna]. */
function move(...cells: [string, number, number][]): {
  rack: Tile[];
  placements: Placement[];
} {
  const rack = cells.map(([l]) => tile(l));
  return {
    rack,
    placements: cells.map(([, row, col], i) => ({
      tileId: rack[i].id,
      row,
      col,
    })),
  };
}
const words = (a: { words: { text: string }[] }) =>
  a.words.map((w) => w.text).sort();

describe("validação bidirecional", () => {
  it("recusa SOL embaixo de CASA (forma CS e SL)", () => {
    const b = boardFrom(["CASA"]);
    const { rack, placements } = move(["S", 1, 0], ["O", 1, 1], ["L", 1, 2]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.error).toBe("invalid_word");
    const bad = a.words.filter((w) => !w.valid).map((w) => w.text);
    expect(bad).toContain("CS");
    expect(bad).toContain("SL");
    expect(a.words.find((w) => w.text === "SOL")?.valid).toBe(true);
    expect(a.score).toBe(0);
  });

  it("aceita SOL usando o S de CASA, na vertical", () => {
    const b = boardFrom(["CASA"]);
    const { rack, placements } = move(["O", 1, 2], ["L", 2, 2]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.error).toBeNull();
    expect(words(a)).toEqual(["SOL"]);
  });

  it("horizontal válida com cruzamento vertical inválido", () => {
    // MAR sobre a linha 1 com o M embaixo do C (forma CM)
    const b = boardFrom(["CASA"]);
    const { rack, placements } = move(["M", 1, 0], ["A", 1, 1]);
    // M sob C → "CM"; A sob A → "AA"
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.error).toBe("invalid_word");
  });

  it("vertical válida com cruzamento horizontal inválido", () => {
    const b = boardFrom(["...", "C..", "A..", "S..", "A.."]);
    // coloca "OI" na vertical ao lado: O ao lado do C forma "CO" (inválida), I ao lado do A forma "AI"
    const { rack, placements } = move(["O", 1, 1], ["I", 2, 1]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.words.find((w) => w.text === "OI")?.valid).toBe(true);
    expect(a.words.find((w) => w.text === "CO")?.valid).toBe(false);
    expect(a.error).toBe("invalid_word");
  });

  it("principal inválida com cruzamentos válidos", () => {
    const b = boardFrom(["CASA"]);
    // "SS" na vertical a partir do S: inválida
    const { rack, placements } = move(["S", 1, 2]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.error).toBe("invalid_word");
  });

  it("paralelas com cruzamentos válidos (AS sob TO → TA, OS e AS)", () => {
    const b = boardFrom(["TO"]);
    const { rack, placements } = move(["A", 1, 0], ["S", 1, 1]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.error).toBeNull();
    expect(words(a)).toEqual(["AS", "OS", "TA"]);
  });

  it("paralelas com cruzamento inválido", () => {
    const b = boardFrom(["TO"]);
    const { rack, placements } = move(["O", 1, 0], ["S", 1, 1]); // TO, OS e OS: válidas
    expect(analyzeMove(b, rack, placements, list(), cfg).error).toBeNull();
    const m2 = move(["E", 1, 0], ["U", 1, 1]); // TE ok, OU ok, EU ok → válida
    expect(
      analyzeMove(b, m2.rack, m2.placements, list(), cfg).error,
    ).toBeNull();
    const m3 = move(["A", 1, 0], ["R", 1, 1]); // TA ok, OR inválida, AR inválida
    expect(analyzeMove(b, m3.rack, m3.placements, list(), cfg).error).toBe(
      "invalid_word",
    );
  });

  it("forma três ou mais palavras de uma vez e soma cada uma", () => {
    const b = boardFrom(["TO"]);
    const { rack, placements } = move(["A", 1, 0], ["S", 1, 1]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.words).toHaveLength(3);
    expect(a.score).toBe(a.words.reduce((s, w) => s + w.score, 0));
  });

  it("duas palavras iguais em lugares diferentes contam as duas", () => {
    const b = boardFrom(["A.A"]);
    const { rack, placements } = move(["S", 1, 0], ["E", 1, 1], ["S", 1, 2]);
    // verticais: AS (col 0) e AS (col 2), cada uma com sua chave
    const a = analyzeMove(b, rack, placements, list(), cfg);
    const as = a.words.filter((w) => w.text === "AS");
    expect(as).toHaveLength(2);
    expect(new Set(as.map((w) => w.key)).size).toBe(2);
  });

  it("aceita ampliar uma palavra: CASA → CASAS", () => {
    const b = boardFrom(["CASA"]);
    const { rack, placements } = move(["S", 0, 4]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.error).toBeNull();
    expect(words(a)).toEqual(["CASAS"]);
  });

  it("ampliação que vira palavra inválida é recusada", () => {
    const b = boardFrom(["CASA"]);
    const { rack, placements } = move(["R", 0, 4]);
    expect(analyzeMove(b, rack, placements, list(), cfg).error).toBe(
      "invalid_word",
    );
  });

  it("recusa peças desconectadas", () => {
    const b = boardFrom(["CASA"]);
    const { rack, placements } = move(["O", 3, 3], ["S", 3, 4]);
    expect(analyzeMove(b, rack, placements, list(), cfg).error).toBe(
      "disconnected",
    );
  });

  it("encostar só na diagonal não liga", () => {
    const b = boardFrom(["CASA"]);
    const { rack, placements } = move(["O", 1, 4], ["S", 1, 5]);
    expect(analyzeMove(b, rack, placements, list(), cfg).error).toBe(
      "disconnected",
    );
  });

  it("letra sozinha não é palavra secundária", () => {
    const b = boardFrom(["CASA"]);
    const placed = [{ tileId: "a", row: 1, col: 3, tile: tile("S") }];
    const ws = extractAffectedWords(b, placed, list());
    expect(ws.map((w) => w.text)).toEqual(["AS"]);
  });

  it("palavras na borda do tabuleiro", () => {
    const b = boardFrom(
      ["", "", "", "", "", "", "", "", "", "", ".......CAS"],
      11,
    );
    const { rack, placements } = move(["A", 10, 10]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    expect(a.error).toBeNull();
    expect(words(a)).toEqual(["CASA"]);
  });

  it("recusa peças fora da linha, com buraco ou em casa ocupada", () => {
    const b = boardFrom(["CASA"]);
    expect(
      analyzeMove(
        b,
        ...(Object.values(move(["O", 1, 2], ["S", 2, 3])) as [
          Tile[],
          Placement[],
        ]),
        list(),
        cfg,
      ).error,
    ).toBe("not_aligned");
    expect(
      analyzeMove(
        b,
        ...(Object.values(move(["O", 1, 2], ["L", 3, 2])) as [
          Tile[],
          Placement[],
        ]),
        list(),
        cfg,
      ).error,
    ).toBe("gap");
    expect(
      analyzeMove(
        b,
        ...(Object.values(move(["O", 0, 2])) as [Tile[], Placement[]]),
        list(),
        cfg,
      ).error,
    ).toBe("occupied");
  });

  it("recusa peça que não está na mão", () => {
    const b = boardFrom(["CASA"]);
    const a = analyzeMove(
      b,
      [tile("S")],
      [{ tileId: "outra", row: 0, col: 4 }],
      list(),
      cfg,
    );
    expect(a.error).toBe("not_in_rack");
  });

  it("pontua cada palavra uma vez, com multiplicador só nas casas novas", () => {
    // 2P no fim de CASA (já ocupada) não conta; 2L na casa nova conta
    const b = boardFrom(["CASA"], 11, {
      [cellKey(0, 3)]: "2P",
      [cellKey(0, 4)]: "2L",
    });
    const { rack, placements } = move(["S", 0, 4]);
    const a = analyzeMove(b, rack, placements, list(), cfg);
    // C3 A1 S1 A1 + S1×2 = 8
    expect(a.score).toBe(8);
    expect(a.words).toHaveLength(1);
  });

  it("bônus por usar a mão inteira (SOL → GIRASSOL com as 7 peças)", () => {
    const b = boardFrom(["", "", "", "", "", "", ".....G"], 13);
    const m = move(
      ["I", 6, 6],
      ["R", 6, 7],
      ["A", 6, 8],
      ["S", 6, 9],
      ["S", 6, 10],
      ["O", 6, 11],
      ["L", 6, 12],
    );
    const a = analyzeMove(b, m.rack, m.placements, list(), cfg);
    expect(a.error).toBeNull();
    expect(a.bonus).toBe(30);
    expect(a.score).toBe(a.words[0].score + 30);
    // com 6 peças não há bônus
    const b2 = boardFrom(["", "", "", "", "", "", ".....GI"], 13);
    const m6 = move(
      ["R", 6, 7],
      ["A", 6, 8],
      ["S", 6, 9],
      ["S", 6, 10],
      ["O", 6, 11],
      ["L", 6, 12],
    );
    expect(analyzeMove(b2, m6.rack, m6.placements, list(), cfg).bonus).toBe(0);
  });
});

describe("bônus de combinação (várias palavras na mesma jogada)", () => {
  const combo = { ...cfg, multiWordBonus: 5 };
  it("uma palavra: sem bônus; duas: +5; três: +10; jogada recusada: nada", () => {
    // S no canto de "DA" sobre "O": AS (vertical) e OS (horizontal) → duas palavras
    const two = move(["S", 1, 1]);
    const a2 = analyzeMove(
      boardFrom(["DA", "O."]),
      two.rack,
      two.placements,
      list(),
      combo,
    );
    expect(a2.words.map((w) => w.text).sort()).toEqual(["AS", "OS"]);
    expect(a2.combo).toBe(5);
    expect(a2.score).toBe(a2.words.reduce((s, w) => s + w.score, 0) + 5);
    // CASA → CASAS: uma palavra só
    const one = move(["S", 0, 4]);
    expect(
      analyzeMove(boardFrom(["CASA"]), one.rack, one.placements, list(), combo)
        .combo,
    ).toBe(0);
    // AS embaixo de TO: TA, OS e AS → três palavras
    const three = move(["A", 1, 0], ["S", 1, 1]);
    const a3 = analyzeMove(
      boardFrom(["TO"]),
      three.rack,
      three.placements,
      list(),
      combo,
    );
    expect(a3.words).toHaveLength(3);
    expect(a3.combo).toBe(10);
    // uma das palavras não existe: a jogada é recusada e não há bônus
    const bad = move(["A", 1, 0], ["R", 1, 1]);
    const ab = analyzeMove(
      boardFrom(["TO"]),
      bad.rack,
      bad.placements,
      list(),
      combo,
    );
    expect(ab.error).toBe("invalid_word");
    expect(ab.score).toBe(0);
    expect(ab.combo).toBeUndefined();
  });

  it("o motor soma o bônus no placar e registra na última jogada", () => {
    const g = createGame(makeConfig("rapida"), "combo");
    g.board.tiles = {
      [cellKey(3, 3)]: tile("D"),
      [cellKey(3, 4)]: tile("A"),
      [cellKey(4, 3)]: tile("O"),
    };
    g.board.premiums = {};
    const s = tile("S");
    g.racks[0] = [s, ...g.racks[0].slice(1)];
    const r = play(g, 0, [{ tileId: s.id, row: 4, col: 4 }], list());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.lastMove?.combo).toBe(5);
    expect(r.state.scores[0]).toBe(
      r.analysis!.words.reduce((a, w) => a + w.score, 0) + 5,
    );
  });

  it("sem o campo no config (partida antiga), nada de bônus", () => {
    const three = move(["A", 1, 0], ["S", 1, 1]);
    const a = analyzeMove(
      boardFrom(["TO"]),
      three.rack,
      three.placements,
      list(),
      cfg,
    );
    expect(a.combo).toBe(0);
  });
});
