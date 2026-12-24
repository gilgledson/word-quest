import { afterEach, describe, expect, it } from "vitest";
import {
  confirmChips,
  confirmMessage,
  summaryText,
} from "../features/puzzle/messages";
import { setLang } from "../i18n";

describe("Mensagem depois de confirmar a jogada", () => {
  it.each([
    [
      { won: 0, penalty: 1, returned: 1 },
      "Nenhuma letra certa · −1 ponto · 1 letra voltou ao banco",
    ],
    [
      { won: 0, penalty: 2, returned: 2 },
      "Nenhuma letra certa · −2 pontos · 2 letras voltaram ao banco",
    ],
    [{ won: 3, penalty: 0, returned: 0 }, "+3 pontos"],
    [{ won: 1, penalty: 0, returned: 0 }, "+1 ponto"],
    [
      { won: 4, penalty: 1, returned: 1 },
      "+4 pontos · −1 ponto · 1 letra voltou ao banco",
    ],
    [
      { won: 2, penalty: 0, returned: 3 },
      "+2 pontos · 3 letras voltaram ao banco",
    ],
    [{ won: 0, penalty: 0, returned: 0 }, "Nenhuma letra certa"],
  ])("%j → %s", (input, text) => {
    expect(confirmMessage(input)).toBe(text);
  });
  it("concorda o verbo com o número e nunca mistura singular e plural", () => {
    for (let n = 1; n <= 5; n++) {
      const text = confirmMessage({ won: 0, penalty: n, returned: n });
      expect(text).toMatch(
        n === 1 ? /1 letra voltou/ : new RegExp(`${n} letras voltaram`),
      );
      expect(text).toMatch(
        n === 1 ? /−1 ponto(?!s)/ : new RegExp(`−${n} pontos`),
      );
    }
  });
});

describe("Resumo da jogada em etiquetas", () => {
  afterEach(() => setLang("pt"));
  it("pontos em verde; letras erradas e desconto juntos em vermelho", () => {
    expect(confirmChips({ won: 3, penalty: 2, returned: 2 })).toEqual([
      { tone: "good", text: "+3 pontos" },
      { tone: "bad", text: "2 letras erradas · −2" },
    ]);
    expect(confirmChips({ won: 1, penalty: 0, returned: 0 })).toEqual([
      { tone: "good", text: "+1 ponto" },
    ]);
    expect(confirmChips({ won: 0, penalty: 1, returned: 1 })).toEqual([
      { tone: "bad", text: "1 letra errada · −1" },
    ]);
    // Placar em 0: a letra errada volta ao banco sem desconto.
    expect(confirmChips({ won: 0, penalty: 0, returned: 1 })).toEqual([
      { tone: "bad", text: "1 letra errada" },
    ]);
    expect(confirmChips({ won: 0, penalty: 0, returned: 0 })).toEqual([
      { tone: "bad", text: "Nenhuma letra certa" },
    ]);
  });
  it("tempo esgotado vem na frente, em cinza-azulado", () => {
    expect(confirmChips({ won: 2, penalty: 0, returned: 0 }, true)).toEqual([
      { tone: "info", text: "Tempo esgotado" },
      { tone: "good", text: "+2 pontos" },
    ]);
  });
  it("em inglês e em espanhol, sem depender do texto em português", () => {
    setLang("en");
    expect(confirmChips({ won: 1, penalty: 2, returned: 2 }, true)).toEqual([
      { tone: "info", text: "Time's up" },
      { tone: "good", text: "+1 point" },
      { tone: "bad", text: "2 wrong letters · −2" },
    ]);
    expect(confirmChips({ won: 0, penalty: 0, returned: 0 })).toEqual([
      { tone: "bad", text: "No right letters" },
    ]);
    setLang("es");
    expect(confirmChips({ won: 4, penalty: 1, returned: 1 }, true)).toEqual([
      { tone: "info", text: "Tiempo agotado" },
      { tone: "good", text: "+4 puntos" },
      { tone: "bad", text: "1 letra incorrecta · −1" },
    ]);
    expect(confirmChips({ won: 0, penalty: 0, returned: 0 })).toEqual([
      { tone: "bad", text: "Ninguna letra correcta" },
    ]);
  });
  it("a frase completa (aviso e leitor de tela) leva o lembrete e o tempo esgotado", () => {
    const move = { won: 0, penalty: 1, returned: 1 };
    expect(summaryText({ move })).toBe(confirmMessage(move));
    expect(summaryText({ move, note: "Lembrete", timeUp: true })).toBe(
      "Tempo esgotado. Nenhuma letra certa · −1 ponto · 1 letra voltou ao banco · Lembrete",
    );
  });
});
