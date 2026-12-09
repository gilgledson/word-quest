import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useTemaIAHomeUp } from "../features/TemaIAHome";
import { roomThemeName } from "../game/online";
import { initialPlayer } from "../services/repository";
import {
  criarTema,
  gradeParaJogar,
  gradeTemaIA,
  marcarHomeVisto,
  restantesHoje,
  setTemaBackend,
  temGratis,
  useTemasIA,
} from "../services/temaIA";
import { appCheckMode } from "../services/appCheckMode";
import { usePlayer } from "../stores/player";
import { today } from "../data/catalog";
import { PuzzleEngine } from "../game/crossword-engine";
import {
  TEMA_IA_PREFIX,
  TEMA_IA_PRICE,
  gradeId,
  limparTema,
  montarGrade,
  novaGrade,
  novoTemaId,
  slugTema,
  temaDaGrade,
  type TemaEntrada,
  type TemaIA,
} from "../game/temaIA";
import futebol from "./data/tema-ia-futebol.json";

const entradas = futebol as TemaEntrada[];
const tema = (): TemaIA => ({
  id: novoTemaId("Futebol", 1_000),
  nome: "Futebol",
  pedido: "futebol",
  aviso: "",
  lang: "pt",
  palavras: entradas,
  criadoEm: 1_000,
  grades: [],
});

describe("Crie seu tema: texto e ids", () => {
  it("limpa o texto e gera a chave do cache sem acento", () => {
    expect(limparTema("  Harry   Potter \n")).toBe("Harry Potter");
    expect(slugTema("São Paulo F.C.!")).toBe("sao-paulo-f-c");
    expect(slugTema("???")).toBe("tema");
  });
  it("grade do tema conta como partida do Casual e acha o tema de volta", () => {
    const t = tema();
    const id = gradeId(t, 1);
    expect(id.startsWith(TEMA_IA_PREFIX)).toBe(true);
    expect(id.startsWith("casual-")).toBe(true);
    const r = novaGrade(t, "6x6", 7, 20)!;
    expect(temaDaGrade([r.tema], r.grade.id)?.nome).toBe("Futebol");
    expect(temaDaGrade([r.tema], "casual-praia-1")).toBeUndefined();
  });
});

describe("Crie seu tema: montagem da grade", () => {
  it("monta uma grade 6×6 válida para o motor do jogo, com pistas e dicas da lista", () => {
    const g = montarGrade(entradas, {
      id: "casual-ia-teste-1",
      rows: 6,
      cols: 6,
      minWords: 6,
      seed: 42,
      tries: 30,
    });
    expect(g).not.toBeNull();
    expect(g!.words.length).toBeGreaterThanOrEqual(6);
    const byWord = new Map(entradas.map((e) => [e.palavra, e]));
    for (const w of g!.words) {
      expect(byWord.get(w.answer)?.pista).toBe(w.clue);
      expect(w.answer.length).toBeLessThanOrEqual(5);
    }
    // Começa uma partida de verdade com a grade.
    const s = new PuzzleEngine(g!).start("semente", "medio");
    expect(Object.keys(s.tiles).length).toBeGreaterThan(0);
  });
  it("monta 7×7 e a mesma semente dá a mesma grade", () => {
    const opts = { id: "x", rows: 7, cols: 7, minWords: 7, seed: 3, tries: 20 };
    const a = montarGrade(entradas, opts);
    const b = montarGrade(entradas, opts);
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
  });
  it("grade nova do mesmo tema evita repetir as palavras da anterior", () => {
    const um = novaGrade(tema(), "6x6", 11, 30)!;
    const dois = novaGrade(um.tema, "6x6", 12, 30)!;
    expect(dois.grade.id).not.toBe(um.grade.id);
    expect(dois.tema.grades.map((g) => g.id)).toEqual([
      dois.grade.id,
      um.grade.id,
    ]);
    const antes = new Set(um.grade.words.map((w) => w.answer));
    const repetidas = dois.grade.words.filter((w) => antes.has(w.answer));
    expect(repetidas.length).toBeLessThan(dois.grade.words.length);
  });
  it("lista pobre demais não rende grade", () => {
    expect(
      montarGrade(entradas.slice(0, 4), {
        id: "x",
        rows: 6,
        cols: 6,
        minWords: 6,
        seed: 1,
        tries: 5,
      }),
    ).toBeNull();
  });
});

describe("Crie seu tema no aparelho: cobrança, tema grátis do dia e sala com amigo", () => {
  const resposta = { tema: "Futebol", aviso: "", palavras: entradas };
  /** Sem `gratis`, o tema grátis de hoje já foi usado (os testes de cobrança). */
  const start = (coins: number, gratis = false) => {
    localStorage.clear();
    useTemasIA.setState({
      temas: [],
      partidas: {},
      criacao: undefined,
      gratisDia: undefined,
      gratisUsado: gratis ? undefined : today(),
      restantes: undefined,
    });
    usePlayer.setState({ player: { ...initialPlayer, coins }, ready: true });
  };
  afterEach(() => setTemaBackend(undefined));

  it("cobra o preço, cria o tema, guarda e conta a partida", async () => {
    start(500);
    setTemaBackend(async () => resposta);
    const c = await criarTema("  Futebol ", "6x6");
    expect(c).toMatchObject({ status: "pronto" });
    expect(usePlayer.getState().player.coins).toBe(500 - TEMA_IA_PRICE);
    const [tema] = useTemasIA.getState().temas;
    expect(tema.nome).toBe("Futebol");
    expect(tema.grades).toHaveLength(1);
    // A primeira partida usa a grade criada; as próximas, grades novas (de graça).
    expect(gradeParaJogar(tema.id, "6x6", false)).toBe(tema.grades[0].id);
    const nova = gradeParaJogar(tema.id, "6x6", true)!;
    expect(nova).not.toBe(tema.grades[0].id);
    expect(gradeTemaIA(nova)?.id).toBe(nova);
    expect(useTemasIA.getState().partidas[tema.id]).toBe(2);
    expect(usePlayer.getState().player.coins).toBe(500 - TEMA_IA_PRICE);
    // Guardado no aparelho.
    expect(
      JSON.parse(localStorage.getItem("wordquest.temasIA")!).temas,
    ).toHaveLength(1);
  });
  it("devolve as moedas quando o servidor falha e avisa o limite do dia", async () => {
    start(500);
    setTemaBackend(async () => {
      throw Object.assign(new Error("x"), {
        code: "functions/resource-exhausted",
      });
    });
    const c = await criarTema("Futebol", "6x6");
    expect(c).toMatchObject({ status: "erro", erro: "limite" });
    expect(usePlayer.getState().player.coins).toBe(500);
    expect(useTemasIA.getState().temas).toHaveLength(0);
    // O botão de criar fica travado até o dia virar.
    expect(restantesHoje(useTemasIA.getState())).toBe(0);
  });
  it("guarda quantas criações o servidor ainda deixa fazer hoje", async () => {
    start(500);
    expect(restantesHoje(useTemasIA.getState())).toBeUndefined();
    setTemaBackend(async () => ({ ...resposta, restantes: 3 }));
    await criarTema("Futebol", "6x6");
    expect(restantesHoje(useTemasIA.getState())).toBe(3);
    expect(restantesHoje(useTemasIA.getState(), "2000-01-01")).toBeUndefined();
  });
  it("App Check recusado vira erro de verificação e devolve as moedas", async () => {
    start(500);
    setTemaBackend(async () => {
      throw Object.assign(new Error("x"), {
        code: "functions/unauthenticated",
      });
    });
    const c = await criarTema("Futebol", "6x6");
    expect(c).toMatchObject({ status: "erro", erro: "verificacao" });
    expect(usePlayer.getState().player.coins).toBe(500);
  });
  it("o 1º tema do dia é grátis, sem vídeo; o 2º pede moedas", async () => {
    start(10, true);
    setTemaBackend(async () => resposta);
    expect(temGratis(useTemasIA.getState())).toBe(true);
    expect((await criarTema("Futebol", "7x7")).status).toBe("pronto");
    expect(usePlayer.getState().player.coins).toBe(10);
    expect(temGratis(useTemasIA.getState())).toBe(false);
    await expect(criarTema("Praia", "6x6")).rejects.toThrow();
    expect(temGratis(useTemasIA.getState(), "2099-01-01")).toBe(true);
  });
  it("a sala leva o nome do tema da IA para o amigo", () => {
    expect(
      roomThemeName({ puzzleId: "casual-ia-x-1", themeName: "Futebol" }),
    ).toBe("Futebol");
    expect(roomThemeName({ puzzleId: "casual-ia-x-1" })).toBeUndefined();
  });
});

describe("Crie seu tema: aviso na tela inicial", () => {
  afterEach(() => localStorage.removeItem("wordquest.temaIA.fake"));
  it("aparece até o jogador abrir o recurso, fechar o aviso ou ter um tema", () => {
    localStorage.setItem("wordquest.temaIA.fake", "1");
    useTemasIA.setState({ temas: [], homeVisto: false });
    const { result, rerender } = renderHook(() => useTemaIAHomeUp());
    expect(result.current).toBe(true);
    act(() => marcarHomeVisto());
    rerender();
    expect(result.current).toBe(false);
    expect(
      JSON.parse(localStorage.getItem("wordquest.temasIA") ?? "{}").homeVisto,
    ).toBe(true);
    act(() => useTemasIA.setState({ homeVisto: false, temas: [tema()] }));
    rerender();
    expect(result.current).toBe(false);
  });
});

describe("Crie seu tema: só onde há App Check", () => {
  it("a Function só aceita o jogo verificado: sem App Check, o modo fica 'off'", () => {
    const base = { plugin: true, siteKey: "", debugToken: "" };
    expect(appCheckMode({ ...base, native: true, host: "localhost" })).toBe(
      "native",
    );
    expect(
      appCheckMode({ ...base, native: false, host: "jogar.wordquest.com.br" }),
    ).toBe("off");
  });
});
