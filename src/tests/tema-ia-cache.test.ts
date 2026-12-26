import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { bancoDoTema } from "../game/temaIA";
import {
  bancoDoTemaJev,
  bancoParaGrade,
  bancoServidor,
  chaveTema,
  chavesTema,
  contarGrades,
  fechaGrades,
  gerarTema,
  GRADES_MIN,
  pedidoIA,
  type EntradaIA,
} from "../../functions/temaIA.js";
import lista from "./fixtures/tema-familia.json";

const familia = lista as EntradaIA[];

describe("Crie seu tema: cache e tabuleiros por pedido", () => {
  it("a chave do cache ignora acento, maiúsculas e plural", () => {
    expect(chaveTema("Frutas")).toBe(chaveTema("fruta"));
    expect(chaveTema("Animais")).toBe("animal");
    expect(chaveTema("Limões")).toBe("limao");
    expect(chaveTema("Pães")).toBe("pao");
    expect(chaveTema("Flores")).toBe("flor");
    expect(chaveTema("FAMÍLIA!")).toBe("familia");
    expect(chaveTema("Comidas típicas")).toBe("comida-tipica");
    // Palavras curtas não perdem o "s" (mês, gás).
    expect(chaveTema("Gás")).toBe("gas");
  });
  it("o plural segue a regra do idioma", () => {
    expect(chaveTema("Volcanoes", "en")).toBe(chaveTema("volcano", "en"));
    expect(chaveTema("Berries", "en")).toBe("berry");
    expect(chaveTema("Beaches", "en")).toBe("beach");
    expect(chaveTema("Dinosaurs", "en")).toBe("dinosaur");
    expect(chaveTema("Luces", "es")).toBe("luz");
    expect(chaveTema("Canciones", "es")).toBe("cancion");
    expect(chaveTema("Animales", "es")).toBe("animal");
    expect(chaveTema("Playas", "es")).toBe("playa");
  });
  it("procura também pelo slug antigo (temas guardados antes da chave nova)", () => {
    expect(chavesTema("Frutas")).toEqual(["fruta", "frutas"]);
    expect(chavesTema("fruta")).toEqual(["fruta"]);
  });
  it("uma lista de verdade fecha 3 tabuleiros diferentes em cada tamanho", () => {
    const g = contarGrades(familia);
    expect(g).toEqual({ "6x6": GRADES_MIN, "7x7": GRADES_MIN });
    expect(fechaGrades(g)).toBe(true);
  }, 30_000);
  it("lista pobre não fecha", () => {
    const pobre = familia.slice(0, 8);
    expect(fechaGrades(contarGrades(pobre))).toBe(false);
  }, 30_000);
  it("quando a lista não fecha, pede uma vez mais palavras curtas e junta as novas", async () => {
    // Só palavras de 6 letras: não cabem no 6×6, então a lista não fecha as grades.
    const seis = familia.filter((e) => e.palavra.length === 6);
    const pobre = [
      ...seis,
      ...Array.from({ length: 30 - seis.length }, (_, i) => ({
        palavra: "BRAVO" + "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i],
        tipo: "nome" as const,
        pista: `Nome ${i}`,
        dica: "",
      })),
    ];
    const curtas = familia.filter((e) => e.palavra.length < 6);
    type Pedido = {
      instructions: string;
      input: string;
      text: { format: { name: string } };
    };
    const ask = vi.fn(async (pedido: unknown) => {
      const p = pedido as Pedido;
      let text = JSON.stringify({ tema: "", aviso: "", palavras: [] });
      if (p.text.format.name === "revisao_tema")
        text = JSON.stringify({ problemas: [] });
      else if (p.input.includes("Faltam palavras"))
        text = JSON.stringify({
          tema: "",
          aviso: "",
          palavras: curtas,
        });
      else if (p.instructions === pedidoIA("x", "pt").instructions)
        text = JSON.stringify({ tema: "Família", aviso: "", palavras: pobre });
      return { text, input: 1, output: 1 };
    });
    const r = await gerarTema("família", "pt", ask);
    const completar = ask.mock.calls.filter((c) =>
      (c[0] as Pedido).input.includes("Faltam palavras"),
    );
    expect(completar).toHaveLength(1);
    expect(r.completadas).toBe(curtas.length);
    expect(r.palavras).toHaveLength(30 + curtas.length);
    expect(fechaGrades(r.grades)).toBe(true);
  }, 30_000);
});

describe("Crie seu tema: banco do jogo escolhido pelo Jev", () => {
  const jevQueAprova =
    (aprovar: (palavra: string) => boolean) => async (pedido: unknown) => {
      const p = pedido as {
        state: { palavras: { palavra: string }[] };
      };
      return {
        answers: Object.fromEntries(
          p.state.palavras.map((x, j) => [
            `tema_${j}`,
            { type: "noul", noul: aprovar(x.palavra) ? 0.9 : 0.1 },
          ]),
        ),
        usage: { input_tokens: 100 },
      };
    };
  it("o banco do servidor é o mesmo do app", () => {
    for (const l of ["pt", "es", "en", "fr"] as const)
      expect(bancoServidor(l).map((e) => [e.palavra, e.pista])).toEqual(
        JSON.parse(readFileSync(`src/game/bancoTema/${l}.json`, "utf8")),
      );
  });
  it("só as de 3 e 4 letras vão ao Jev; fica o que ele aprova e não está na lista", async () => {
    const ask = vi.fn(jevQueAprova((w) => ["LUA", "SOL", "CEU"].includes(w)));
    const r = await bancoDoTemaJev("Espaço", "pt", ask, ["SOL"]);
    expect(r?.palavras.sort()).toEqual(["CEU", "LUA"]);
    const enviadas = ask.mock.calls.flatMap(
      (c) =>
        (c[0] as { state: { palavras: { palavra: string }[] } }).state.palavras,
    );
    expect(enviadas.every((p) => p.palavra.length > 2)).toBe(true);
    expect(enviadas.some((p) => p.palavra === "SOL")).toBe(false);
    expect(r?.input).toBe(ask.mock.calls.length * 100);
  });
  it("Jev fora do ar: null (as grades ficam só com as de 2 letras)", async () => {
    const r = await bancoDoTemaJev("Espaço", "pt", async () => {
      throw new Error("Jev 500");
    });
    expect(r).toBeNull();
    const b = bancoParaGrade("pt", null);
    expect(b.length).toBeGreaterThan(20);
    expect(b.every((e) => e.palavra.length === 2)).toBe(true);
    expect(bancoParaGrade("pt", ["LUA"]).some((e) => e.palavra === "LUA")).toBe(
      true,
    );
  });
  it("o app usa as de 2 letras e as aprovadas", () => {
    const banco = [
      { palavra: "EU", tipo: "palavra" as const, pista: "Eu mesmo" },
      { palavra: "LUA", tipo: "palavra" as const, pista: "Satélite" },
      { palavra: "BOLO", tipo: "palavra" as const, pista: "Doce" },
    ];
    expect(bancoDoTema(banco, ["LUA"]).map((e) => e.palavra)).toEqual([
      "EU",
      "LUA",
    ]);
    expect(bancoDoTema(banco, undefined).map((e) => e.palavra)).toEqual(["EU"]);
  });
  it("gerarTema devolve o banco aprovado pelo Jev", async () => {
    type Pedido = {
      instructions: string;
      input: string;
      text: { format: { name: string } };
    };
    const ask = vi.fn(async (pedido: unknown) => {
      const p = pedido as Pedido;
      let text = JSON.stringify({ tema: "", aviso: "", palavras: [] });
      if (p.text.format.name === "revisao_tema")
        text = JSON.stringify({ problemas: [] });
      else if (p.instructions === pedidoIA("x", "pt").instructions)
        text = JSON.stringify({
          tema: "Família",
          aviso: "",
          palavras: familia,
        });
      return { text, input: 1, output: 1 };
    });
    const r = await gerarTema(
      "família",
      "pt",
      ask,
      undefined,
      null,
      jevQueAprova((w) => ["CASA", "AMOR", "BOLO"].includes(w)),
    );
    expect(r.banco?.length).toBeGreaterThan(0);
    expect(r.banco?.every((w) => ["CASA", "AMOR", "BOLO"].includes(w))).toBe(
      true,
    );
    expect(r.jevBanco?.chamadas).toBeGreaterThan(10);
  }, 60_000);
});
