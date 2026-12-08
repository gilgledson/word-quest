import { describe, expect, it, vi } from "vitest";
import {
  JEV_LOTE,
  filtrarEntradas,
  notasJev,
  pedidosJev,
  revisarComJev,
  separarJev,
} from "../../functions/temaIA.js";

const e = (palavra: string, pista: string) => ({
  palavra,
  tipo: "palavra" as const,
  pista,
  dica: "",
});

type PedidoJev = {
  state: { palavras: { palavra: string; pista: string }[] };
  questions: Record<string, unknown>;
};

/** Jev falso: nota de tema por palavra e de pista por "PALAVRA:pista" (o resto ganha 0,9). */
const jevFalso = (
  tema: Record<string, number>,
  pista: Record<string, number> = {},
) =>
  vi.fn(async (pedido: unknown) => {
    const p = pedido as PedidoJev;
    const answers: Record<string, unknown> = {};
    p.state.palavras.forEach((w, j) => {
      answers[`tema_${j}`] = { type: "noul", noul: tema[w.palavra] ?? 0.9 };
      answers[`pista_${j}`] = {
        type: "noul",
        noul: pista[`${w.palavra}:${w.pista}`] ?? 0.9,
      };
    });
    return { answers };
  });

describe("Crie seu tema: revisão com o Jev", () => {
  it("manda duas perguntas por palavra, em lotes", () => {
    const lista = Array.from({ length: JEV_LOTE + 3 }, (_, i) =>
      e(`P${i}`, `Pista ${i}`),
    );
    const pedidos = pedidosJev("Praia", lista, "pt");
    expect(pedidos).toHaveLength(2);
    expect(Object.keys(pedidos[0].questions)).toHaveLength(JEV_LOTE * 2);
    expect(Object.keys(pedidos[1].questions)).toHaveLength(6);
    expect(JSON.stringify(pedidos[0])).toContain("Praia");
  });

  it("separa fora do tema de pista ruim e deixa ficar o que veio sem nota", () => {
    const lista = [
      e("MAR", "Água salgada"),
      e("RUA", "Passeio"),
      e("SOL", "Calor"),
      e("PA", "Brinquedo"),
    ];
    const notas = notasJev(lista, [
      {
        answers: {
          tema_0: { type: "noul", noul: 0.95 },
          pista_0: { type: "noul", noul: 0.9 },
          tema_1: { type: "noul", noul: 0.1 },
          pista_1: { type: "noul", noul: 0.2 },
          tema_2: { type: "noul", noul: 0.9 },
          pista_2: { type: "noul", noul: 0.3 },
          // PA sem resposta: fica
        },
      },
    ]);
    const { fora, pistaRuim } = separarJev(lista, notas);
    expect(fora.map((p) => p.palavra)).toEqual(["RUA"]);
    expect(pistaRuim.map((p) => p.palavra)).toEqual(["SOL"]);
  });

  it("refaz no GPT só as reprovadas e o Jev confere as substitutas", async () => {
    const lista = filtrarEntradas(
      [
        e("mar", "Água salgada"),
        e("rua", "Via da cidade"),
        e("sol", "Calor"),
        e("areia", "Grãos da praia"),
      ],
      "pt",
    );
    const jev = jevFalso({ RUA: 0.1, LUA: 0.2 }, { "SOL:Calor": 0.2 });
    const ask = vi.fn(async () => ({
      text: JSON.stringify({
        tema: "",
        aviso: "",
        palavras: [
          e("sol", "Astro do dia"), // pista nova para SOL
          e("onda", "Água que quebra"), // no lugar de RUA
          e("lua", "Astro da noite"), // o Jev reprova
          e("mar", "Repetida"), // já está na lista
        ],
      }),
      input: 100,
      output: 50,
    }));
    const r = await revisarComJev("Praia", "pt", lista, ask, jev);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(r.palavras.map((p) => `${p.palavra}:${p.pista}`)).toEqual([
      "MAR:Água salgada",
      "AREIA:Grãos da praia",
      "SOL:Astro do dia",
      "ONDA:Água que quebra",
    ]);
    expect(r.removidas).toEqual([{ palavra: "RUA", motivo: "fora_do_tema" }]);
    expect(r.corrigidas).toEqual([
      { palavra: "SOL", antes: "Calor", pista: "Astro do dia" },
    ]);
    expect(r.novas).toEqual(["ONDA"]);
    expect(r.recusadas).toEqual(["LUA"]);
    expect(r.tokens).toEqual({ input: 100, output: 50 });
  });

  it("sem Jev (falha), a lista segue como veio e o GPT não é chamado", async () => {
    const lista = filtrarEntradas(
      [e("mar", "Água salgada"), e("sol", "Astro do dia")],
      "pt",
    );
    const ask = vi.fn();
    const r = await revisarComJev("Praia", "pt", lista, ask, async () => {
      throw new Error("fora do ar");
    });
    expect(r.palavras).toEqual(lista);
    expect(ask).not.toHaveBeenCalled();
  });
});
