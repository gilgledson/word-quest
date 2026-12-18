import { describe, expect, it, vi } from "vitest";
import {
  MAX_LEN,
  TEMA_MODEL,
  filtrarEntradas,
  juntarCurtas,
  aplicarRevisao,
  gerarTema,
  pedidoRevisao,
  pedidoCurtas,
  langOf,
  lerResposta,
  pedidoIA,
  SYSTEM,
  slugTema,
} from "../../functions/temaIA.js";
import { slugTema as slugApp } from "../game/temaIA";

const e = (palavra: string, pista: string, dica = "", tipo = "palavra") => ({
  palavra,
  tipo,
  pista,
  dica,
});

describe("Crie seu tema no servidor: filtro das entradas da IA", () => {
  it("tira acento, põe em maiúsculas e mantém o Ñ", () => {
    const out = filtrarEntradas(
      [e("Pão", "Café da manhã"), e("niño", "Criança", "", "palavra")],
      "es",
    );
    expect(out.map((x) => x.palavra)).toEqual(["PAO", "NIÑO"]);
  });
  it("aceita nome próprio do universo do tema (não passa pelo dicionário)", () => {
    const [zico] = filtrarEntradas(
      [e("Zico", "Galinho", "Ídolo do clube nos anos 80", "nome")],
      "pt",
    );
    expect(zico).toEqual({
      palavra: "ZICO",
      tipo: "nome",
      pista: "Galinho",
      dica: "Ídolo do clube nos anos 80",
    });
  });
  it("aceita sigla famosa do tema e mantém o tipo", () => {
    const out = filtrarEntradas(
      [
        e("TI", "Setor de sistemas", "", "sigla"),
        e("MP3", "Música", "", "sigla"),
      ],
      "pt",
    );
    expect(out).toEqual([
      { palavra: "TI", tipo: "sigla", pista: "Setor de sistemas" },
    ]);
  });
  it("junta as palavras curtas do segundo pedido sem repetir e só até 3 letras", () => {
    const principal = filtrarEntradas([e("mãe", "Cuida do lar")], "pt");
    const out = juntarCurtas(
      principal,
      [
        { palavra: "MAE", tipo: "palavra", pista: "Outra pista" },
        { palavra: "ELO", tipo: "palavra", pista: "Laço de família" },
        { palavra: "PRIMO", tipo: "palavra", pista: "Filho do tio" },
      ],
      "pt",
    );
    expect(out.map((x) => x.palavra)).toEqual(["MAE", "ELO"]);
    expect(juntarCurtas(principal, undefined, "pt")).toEqual(principal);
  });
  it("o pedido das curtas usa outro texto e o mesmo modelo e formato", () => {
    const a = pedidoIA("Família", "pt");
    const b = pedidoCurtas("Família", "pt");
    expect(b.model).toBe(a.model);
    expect(b.input).toBe(a.input);
    expect(b.instructions).not.toBe(a.instructions);
    expect(b.instructions).toContain("2 e 3 letras");
  });
  it("recusa palavra curta que aparece sozinha na pista", () => {
    const out = filtrarEntradas(
      [e("ter", "Ter parentes"), e("mar", "Água do litoral")],
      "pt",
    );
    expect(out.map((x) => x.palavra)).toEqual(["MAR"]);
  });
  it("a revisão tira as palavras apontadas e lista o que saiu", () => {
    const lista = filtrarEntradas(
      [e("mãe", "Cuida dos filhos"), e("rua", "Passeio em grupo")],
      "pt",
    );
    const r = aplicarRevisao(
      lista,
      JSON.stringify({
        problemas: [
          { palavra: "Rua", motivo: "pista_nao_define", pista_nova: "" },
        ],
      }),
      "pt",
    );
    expect(r).toEqual({
      palavras: [lista[0]],
      removidas: [{ palavra: "RUA", motivo: "pista_nao_define" }],
      corrigidas: [],
    });
    expect(aplicarRevisao(lista, "lixo", "pt")).toBeNull();
    expect(aplicarRevisao(lista, "{}", "pt")).toBeNull();
  });
  it("a revisão conserta a pista de palavra boa em vez de tirar", () => {
    const lista = filtrarEntradas(
      [
        e("ola", "Agua del mar"),
        e("pera", "Postre dulce"),
        e("alga", "Planta"),
        e("cabra", "Animal"),
        e("sal", "Sabor del mar"),
      ],
      "es",
    );
    const r = aplicarRevisao(
      lista,
      JSON.stringify({
        problemas: [
          { palavra: "OLA", motivo: "pista_errada", pista_nova: "Onda grande" },
          {
            palavra: "PERA",
            motivo: "pista_nao_define",
            pista_nova: "Fruta con forma de gota",
          }, // longa
          {
            palavra: "ALGA",
            motivo: "pista_errada",
            pista_nova: "Sabor del mar",
          }, // repetida
          { palavra: "CABRA", motivo: "fora_do_tema", pista_nova: "Da leche" }, // não conserta
        ],
      }),
      "es",
    )!;
    expect(r.palavras.map((p) => `${p.palavra}:${p.pista}`)).toEqual([
      "OLA:Onda grande",
      "SAL:Sabor del mar",
    ]);
    expect(r.corrigidas).toEqual([
      { palavra: "OLA", antes: "Agua del mar", pista: "Onda grande" },
    ]);
    expect(r.removidas).toEqual([
      { palavra: "PERA", motivo: "pista_nao_define" },
      { palavra: "ALGA", motivo: "pista_errada" },
      { palavra: "CABRA", motivo: "fora_do_tema" },
    ]);
  });
  it("gerarTema junta lista, curtas e revisão e soma os tokens", async () => {
    const lista = Array.from({ length: 30 }, (_, i) => ({
      palavra:
        "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i % 26] +
        "AR" +
        "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(i / 26)],
      tipo: "palavra",
      pista: `Pista numero ${i}`,
      dica: "",
    }));
    type Pedido = { instructions: string; text: { format: { name: string } } };
    const ask = vi.fn(async (pedido: unknown) => {
      const p = pedido as Pedido;
      const text =
        p.text.format.name === "revisao_tema"
          ? JSON.stringify({
              problemas: [
                { palavra: "AARA", motivo: "fora_do_tema", pista_nova: "" },
              ],
            })
          : p.instructions === pedidoIA("x", "pt").instructions
            ? JSON.stringify({ tema: "Teste", aviso: "", palavras: lista })
            : JSON.stringify({ tema: "", aviso: "", palavras: [] });
      return { text, input: 10, output: 5 };
    });
    const r = await gerarTema("teste", "pt", ask);
    expect(r.tema).toBe("Teste");
    expect(r.geradas).toBe(30);
    expect(r.palavras).toHaveLength(29);
    expect(r.removidas).toEqual([{ palavra: "AARA", motivo: "fora_do_tema" }]);
    expect(r.tokens.input).toBe(ask.mock.calls.length * 10);
  }, 30_000);
  it("o pedido de revisão leva o tema e cada palavra com a pista", () => {
    const b = pedidoRevisao(
      "Família",
      [{ palavra: "MAE", tipo: "palavra", pista: "Cuida dos filhos" }],
      "pt",
    );
    expect(b.input).toContain("Tema: Família");
    expect(b.input).toContain("MAE | Cuida dos filhos");
  });
  it("recusa o que não cabe no jogo", () => {
    const out = filtrarEntradas(
      [
        e("bola de gude", "Brinquedo"), // mais de uma palavra
        e("A", "Letra"), // curta
        e("FUTEBOL", "Esporte"), // maior que MAX_LEN
        e("cerveja", "Bebida"), // bloqueada
        e("gol", "Golaço de placa"), // curta dentro de outra palavra da pista: vale
        e("rede", "Rede da trave"), // pista com a resposta
        e("trave", "Poste", "A trave do gol"), // dica com a resposta
        e("bola", "Pista longa demais aqui"), // mais de 18 caracteres
        e("time", "Equipadíssimo"), // palavra da pista com mais de 9 letras
        e("juiz", "Apita"),
        e("apito", "Apita"), // pista repetida
        e("juiz", "Árbitro"), // palavra repetida
      ],
      "pt",
    );
    expect(out.map((x) => x.palavra)).toEqual(["GOL", "JUIZ"]);
    expect(MAX_LEN).toBe(6);
  });
  it("junta quebras de linha da pista em espaços", () => {
    const [x] = filtrarEntradas([e("gol", "Bola\nna rede")], "pt");
    expect(x.pista).toBe("Bola na rede");
  });
  it("lê a resposta JSON e ignora lixo", () => {
    expect(lerResposta("não é json", "pt")).toBeNull();
    const r = lerResposta(
      JSON.stringify({
        tema: "Bebidas e festa",
        aviso: "Criamos seu tabuleiro com o tema Bebidas e festa!",
        palavras: [e("suco", "De laranja"), e("vinho", "Tinto")],
      }),
      "pt",
    )!;
    expect(r.tema).toBe("Bebidas e festa");
    expect(r.aviso).toContain("Bebidas e festa");
    expect(r.palavras.map((x) => x.palavra)).toEqual(["SUCO"]);
  });
});

describe("Crie seu tema no servidor: pedido à IA", () => {
  it("usa o modelo escolhido, o idioma do jogador e o formato fixo", () => {
    const p = pedidoIA("  Harry   Potter ", "es") as unknown as {
      model: string;
      input: string;
      text: { format: { type: string; strict: boolean } };
    };
    expect(p.model).toBe(TEMA_MODEL);
    expect(p.input).toContain("espanhol");
    expect(p.input).toContain("Tema do jogador: Harry Potter");
    expect(p.input).toContain("América Latina");
    expect(SYSTEM).toContain("Idioma do jogador (prioridade máxima)");
    expect(SYSTEM).toContain("TEMPESTADE");
    expect(pedidoRevisao("Heróis", [], "pt").input).toContain("Brasil");
    expect(p.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(langOf("xx")).toBe("pt");
  });
  it("a chave do cache é a mesma no app e no servidor", () => {
    for (const t of ["Harry Potter", "São Paulo F.C.!", "  Ñandú  ", "???"])
      expect(slugTema(t)).toBe(slugApp(t));
  });
});
