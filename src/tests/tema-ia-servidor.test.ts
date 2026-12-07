import { describe, expect, it } from "vitest";
import {
  MAX_LEN,
  TEMA_MODEL,
  filtrarEntradas,
  juntarCurtas,
  aplicarRevisao,
  pedidoRevisao,
  pedidoCurtas,
  langOf,
  lerResposta,
  pedidoIA,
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
        problemas: [{ palavra: "Rua", motivo: "pista_nao_define" }],
      }),
    );
    expect(r).toEqual({ palavras: [lista[0]], removidas: ["RUA"] });
    expect(aplicarRevisao(lista, "lixo")).toBeNull();
    expect(aplicarRevisao(lista, "{}")).toBeNull();
  });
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
    expect(p.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(langOf("xx")).toBe("pt");
  });
  it("a chave do cache é a mesma no app e no servidor", () => {
    for (const t of ["Harry Potter", "São Paulo F.C.!", "  Ñandú  ", "???"])
      expect(slugTema(t)).toBe(slugApp(t));
  });
});
