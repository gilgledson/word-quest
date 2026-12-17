import { describe, expect, it } from "vitest";
import {
  RIVALS_MAX,
  agoOf,
  recentRivals,
  withRival,
  withRivalResult,
} from "../game/rivals";
import { CHAT_GAP_MS, canSay, isChatId } from "../game/duelChat";

const bia = { uid: "b", name: "Bia", avatar: "panda" };
const deilton = { uid: "d", name: "Deílton", avatar: "jogador", frame: "ouro" };

describe("rivais recentes", () => {
  it("guarda o rival da sala e só grava de novo quando algo muda", () => {
    const a = withRival(undefined, bia, 100);
    expect(a.b).toMatchObject({ name: "Bia", at: 100, w: 0, l: 0, d: 0 });
    expect(withRival(a, bia, 100)).toBe(a);
    expect(withRival(a, bia, 50)).toBe(a);
    const renamed = withRival(a, { ...bia, name: "Bia Lu" }, 100);
    expect(renamed.b.name).toBe("Bia Lu");
    expect(withRival(a, bia, 200).b.at).toBe(200);
  });

  it("o resultado entra no placar uma vez por sala", () => {
    let book = withRival(undefined, bia, 1);
    book = withRivalResult(book, "b", "SALA01", "win");
    book = withRivalResult(book, "b", "SALA01", "win");
    book = withRivalResult(book, "b", "SALA02", "loss");
    book = withRivalResult(book, "b", "SALA03", "draw");
    expect(book.b).toMatchObject({ w: 1, l: 1, d: 1 });
    // Sem o rival guardado, nada muda.
    expect(withRivalResult(book, "x", "SALA04", "win")).toBe(book);
    // O placar sobrevive a uma nova partida (nome, rosto e hora mudam).
    expect(withRival(book, { ...bia, avatar: "gato" }, 9).b).toMatchObject({
      w: 1,
      avatar: "gato",
    });
  });

  it("lista do mais recente ao mais antigo e busca sem acento nem caixa", () => {
    const book = withRival(withRival(undefined, bia, 1), deilton, 2);
    expect(recentRivals(book).map((r) => r.uid)).toEqual(["d", "b"]);
    expect(recentRivals(book, "  deil ").map((r) => r.uid)).toEqual(["d"]);
    expect(recentRivals(book, "BIA").map((r) => r.uid)).toEqual(["b"]);
    expect(recentRivals(book, "zé")).toEqual([]);
  });

  it(`guarda só os ${RIVALS_MAX} mais recentes`, () => {
    let book = withRival(undefined, bia, 0);
    for (let i = 1; i <= RIVALS_MAX + 5; i++)
      book = withRival(book, { uid: `u${i}`, name: `P${i}`, avatar: "a" }, i);
    expect(Object.keys(book)).toHaveLength(RIVALS_MAX);
    expect(book.b).toBeUndefined();
    expect(book[`u${RIVALS_MAX + 5}`]).toBeDefined();
  });

  it("há quanto tempo: horas até 2 dias, depois dias", () => {
    const now = 10 * 86_400_000;
    expect(agoOf(now - 2 * 3_600_000, now)).toEqual({ n: 2, unit: "h" });
    expect(agoOf(now - 3 * 86_400_000, now)).toEqual({ n: 3, unit: "d" });
  });
});

describe("mensagens rápidas", () => {
  it("só ids conhecidos, com intervalo entre uma e outra", () => {
    expect(isChatId("boa")).toBe(true);
    expect(isChatId("fogo")).toBe(true);
    expect(isChatId("qualquer coisa")).toBe(false);
    expect(isChatId(3)).toBe(false);
    expect(canSay(undefined, 0)).toBe(true);
    expect(canSay(1000, 1000 + CHAT_GAP_MS - 1)).toBe(false);
    expect(canSay(1000, 1000 + CHAT_GAP_MS)).toBe(true);
  });
});
