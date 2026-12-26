import { afterEach, describe, expect, it } from "vitest";
import {
  bookDay,
  bookKey,
  bookReward,
  nextBookGoal,
  claimBookReward,
  claimableRewards,
  readerLevel,
  READER_TITLES,
  bookMode,
  canonical,
  countMilestones,
  emptyBook,
  finalizeMigration,
  giftCoins,
  mergeBook,
  migrateAdventure,
  migrateTower,
  nextCountMilestone,
  parseBook,
  recordBookWords,
  refreshEarned,
  type BookCatalog,
  type BookState,
} from "../game/book";
import { setBookCatalog } from "../game/bookCatalog";
import { bookT } from "../i18n/book";
import { setLang } from "../i18n";
import { levels } from "../data/catalog";
import {
  positions,
  PuzzleEngine,
  type Owner,
  type Session,
} from "../game/crossword-engine";
import { settleSession } from "../features/puzzle/settleSession";
import { initialPlayer, type Player } from "../services/repository";
import { mergeCloud, parseCloud, cloudText } from "../game/cloudSave";
import ptCatalog from "../data/livro/pt.json";
import esCatalog from "../data/livro/es.json";
import enCatalog from "../data/livro/en.json";
import frCatalog from "../data/livro/fr.json";
import pt from "../data/levels.json";
import es from "../data/es/levels.json";
import en from "../data/en/levels.json";
import fr from "../data/fr/levels.json";
import ptVariants from "../data/level-variants.json";
import esVariants from "../data/es/level-variants.json";
import enVariants from "../data/en/level-variants.json";
import frVariants from "../data/fr/level-variants.json";
import ptTower from "../data/tower.json";
import esTower from "../data/es/tower.json";
import enTower from "../data/en/tower.json";
import frTower from "../data/fr/tower.json";

/** Catálogo pequeno de teste: 2 coleções (a 3ª vazia), raridades variadas. */
const cat = (lang: "pt" | "es" | "en", words: BookCatalog["words"]) =>
  ({
    v: 1,
    lang,
    collections: ["animals", "food", "science"],
    worlds: lang === "pt" ? ["vila"] : lang === "es" ? ["aldea"] : ["village"],
    words,
  }) as BookCatalog;
const many = (n: number, prefix = "W") =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      `${prefix}${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`,
      [i % 2, 0, "pista"] as [number, number, string],
    ]),
  );

describe("chave e modo", () => {
  it("tira acento, mantém o Ñ e só junta DANAR/LENA no espanhol", () => {
    expect(bookKey("Avó")).toBe("AVO");
    expect(bookKey(" país ")).toBe("PAIS");
    expect(bookKey("dañar")).toBe("DAÑAR");
    expect(bookKey("DANAR")).not.toBe(bookKey("DAÑAR"));
    expect(canonical("es", "danar")).toBe("DAÑAR");
    expect(canonical("es", "lena")).toBe("LEÑA");
    expect(canonical("pt", "LENA")).toBe("LENA");
    // Nenhuma outra resposta do espanhol muda com o alias, e N/Ñ continuam distintas.
    const answers = new Set<string>();
    for (const l of es as { words: { answer: string }[] }[])
      for (const w of l.words) answers.add(w.answer);
    for (const a of answers)
      if (a !== "DANAR" && a !== "LENA")
        expect(canonical("es", a)).toBe(bookKey(a));
  });
  it("só Aventura, Diário e Torre entram; modo novo fica fora", () => {
    const base = { daily: false, casual: false, adventure: true };
    expect(bookMode(base)).toBe("adventure");
    expect(bookMode({ ...base, daily: true })).toBe("daily");
    expect(bookMode({ ...base, towerFloor: 3, casual: true })).toBe("tower");
    expect(bookMode({ ...base, casual: true })).toBeNull(); // Casual e tema IA
    expect(bookMode({ ...base, online: true, casual: true })).toBeNull();
    expect(bookMode({ ...base, adventure: false })).toBeNull(); // grade desconhecida
  });
  it("dia: 1 = 1/1/2026; texto inválido vira 0", () => {
    expect(bookDay("2026-01-01")).toBe(1);
    expect(bookDay("2026-12-13")).toBe(347);
    expect(bookDay("xx")).toBe(0);
  });
});

describe("registro", () => {
  it("mesma palavra em fases, variantes, Diário e Torre conta uma vez; idiomas são separados", () => {
    let b = recordBookWords(
      undefined,
      "pt",
      ["CASA", "ANIMAL"],
      "a:vila-1",
      300,
    ).book;
    b = recordBookWords(b, "pt", ["casa"], "d:vila-1", 301).book;
    b = recordBookWords(b, "pt", ["CASA", "ÁGUA"], "t:6", 302).book;
    const r = recordBookWords(b, "es", ["ANIMAL"], "a:aldea-1", 302);
    expect(Object.keys(r.book.words.pt!)).toEqual(["CASA", "ANIMAL", "AGUA"]);
    expect(r.book.words.pt!.CASA).toEqual([300, "a:vila-1"]);
    expect(r.added).toEqual(["ANIMAL"]);
  });
  it("sem palavra nova devolve o mesmo livro", () => {
    const b = recordBookWords(undefined, "pt", ["CASA"], "a:vila-1", 1).book;
    expect(recordBookWords(b, "pt", ["CASA"], "a:vila-2", 2).book).toBe(b);
  });
});

describe("marcos", () => {
  it("5, 10, 25, 50, 75, 100 e depois a cada 25; o próximo nunca é o atual", () => {
    expect(countMilestones(130)).toEqual([5, 10, 25, 50, 75, 100, 125]);
    expect(nextCountMilestone(0)).toBe(5);
    expect(nextCountMilestone(5)).toBe(10);
    expect(nextCountMilestone(100)).toBe(125);
    expect(nextCountMilestone(126)).toBe(150);
  });
  it("15 + 15 de aparelhos diferentes liberam o marco de 25 depois do merge", () => {
    const c = cat("pt", many(40));
    const keys = Object.keys(c.words);
    const a = refreshEarned(
      recordBookWords(undefined, "pt", keys.slice(0, 15), "a:vila-1", 10).book,
      c,
    )!;
    const b = refreshEarned(
      recordBookWords(undefined, "pt", keys.slice(15, 30), "a:vila-2", 11).book,
      c,
    )!;
    expect(a.earned).not.toContain("pt:m:25");
    const m = refreshEarned(mergeBook(a, b), c)!;
    expect(m.earned).toContain("pt:m:25");
    expect(m.earned).not.toContain("pt:m:50");
  });
  it("coleção completa, primeira Épica e Lendária; coleção vazia nunca conta", () => {
    const c = cat("pt", {
      GATO: [0, 4, "p"],
      RATO: [0, 3, "p"],
      PAO: [1, 0, "p"],
    });
    const b = refreshEarned(
      recordBookWords(undefined, "pt", ["GATO", "RATO"], "a:vila-1", 5).book,
      c,
    )!;
    expect(b.earned).toEqual(
      expect.arrayContaining([
        "pt:c:animals",
        "pt:first:epic",
        "pt:first:legendary",
      ]),
    );
    expect(b.earned).not.toContain("pt:c:food");
    expect(b.earned).not.toContain("pt:c:science");
  });
  it("catálogo que cresce não tira o que foi alcançado; palavra fora do catálogo não conta", () => {
    const small = cat("pt", { GATO: [0, 0, "p"] });
    let b = refreshEarned(
      recordBookWords(undefined, "pt", ["GATO", "XYZ"], "a:vila-1", 5).book,
      small,
    )!;
    expect(b.earned).toContain("pt:c:animals");
    const grown = cat("pt", { GATO: [0, 0, "p"], RATO: [0, 0, "p"] });
    b = refreshEarned({ ...b, claimed: ["pt:c:animals"] }, grown)!;
    expect(b.earned).toContain("pt:c:animals");
    expect(b.claimed).toContain("pt:c:animals");
    // XYZ (sem catálogo) passa a contar quando o catálogo a incluir.
    const withXyz = cat("pt", { GATO: [0, 0, "p"], XYZ: [1, 0, "p"] });
    expect(refreshEarned(b, withXyz)!.earned).toContain("pt:c:food");
  });
});

describe("merge e nuvem", () => {
  const a: BookState = {
    ...emptyBook(),
    words: { pt: { CASA: [0, "m"], GATO: [20, "a:vila-2"] } },
    earned: ["pt:m:5"],
    claimed: ["pt:m:5"],
    seen: ["onboarding"],
  };
  const b: BookState = {
    ...emptyBook(),
    words: {
      pt: { CASA: [30, "a:vila-1"], GATO: [10, "t:6"] },
      en: { CAT: [5, "a:village-1"] },
    },
    earned: ["pt:m:10"],
    claimed: [],
    seen: ["first_open"],
    migrated: { adv: 1 },
  };
  it("determinístico; data conhecida vence; a mais antiga vence; união de marcos", () => {
    const m = mergeBook(a, b)!;
    expect(mergeBook(b, a)).toEqual(m);
    expect(m.words.pt!.CASA).toEqual([30, "a:vila-1"]);
    expect(m.words.pt!.GATO).toEqual([10, "t:6"]);
    expect(m.words.en!.CAT).toEqual([5, "a:village-1"]);
    expect(m.earned).toEqual(["pt:m:10", "pt:m:5"]);
    expect(m.claimed).toEqual(["pt:m:5"]);
    expect(m.migrated).toEqual({ adv: 1 });
  });
  it("presente: resgatado congela o valor; senão vale o maior", () => {
    const g = (coins: number, claimed?: boolean): BookState => ({
      ...emptyBook(),
      gift: {
        coins,
        covers: { pt: coins },
        ...(claimed ? { claimed: true as const } : {}),
      },
    });
    expect(mergeBook(g(50, true), g(120))!.gift).toEqual({
      coins: 50,
      covers: { pt: 120 },
      claimed: true,
    });
    expect(mergeBook(g(120), g(50, true))!.gift!.coins).toBe(50);
    expect(mergeBook(g(50), g(120))!.gift!.coins).toBe(120);
  });
  it("save antigo sem livro não apaga o livro local; livro malformado é descartado", () => {
    const local = { ...structuredClone(initialPlayer), book: a } as Player;
    const save = parseCloud(cloudText(structuredClone(initialPlayer)))!;
    expect(mergeCloud(local, save).book?.words.pt?.GATO).toEqual([
      20,
      "a:vila-2",
    ]);
    expect(parseBook({ v: 2 })).toBeUndefined();
    const bad = parseBook({
      v: 1,
      words: { pt: { CASA: [1, "x"], "casa ": [1, "x"], GATO: ["x"] }, xx: {} },
    })!;
    expect(Object.keys(bad.words.pt!)).toEqual(["CASA"]);
    // Ida e volta pela nuvem preserva o livro.
    const round = parseCloud(cloudText(local))!;
    expect(round.book).toEqual(parseBook(a));
  });
  it("moedas: resgate do mesmo marco nos dois aparelhos não soma em dobro (max)", () => {
    const base = { ...structuredClone(initialPlayer), coins: 100 } as Player;
    const claimedOn = (p: Player): Player => ({
      ...p,
      coins: p.coins + 20,
      book: { ...emptyBook(), earned: ["pt:m:5"], claimed: ["pt:m:5"] },
    });
    const A = claimedOn(base);
    const B = claimedOn(base);
    const merged = mergeCloud(A, parseCloud(cloudText(B))!);
    expect(merged.coins).toBe(120);
    expect(merged.book!.claimed).toEqual(["pt:m:5"]);
    // Comportamento herdado (documentado): resgate em A e gasto em B → fica o maior saldo.
    const spent = { ...base, coins: 50 };
    expect(mergeCloud(A, parseCloud(cloudText(spent))!).coins).toBe(120);
  });
});

describe("migração", () => {
  const cats = {
    pt: cat("pt", {
      CASA: [0, 0, "p"],
      GATO: [0, 0, "p"],
      ANIMAL: [0, 0, "p"],
    }),
    es: cat("es", {
      CASA: [0, 0, "p"],
      ANIMAL: [0, 0, "p"],
      DAÑAR: [0, 0, "p"],
    }),
    en: cat("en", { CAT: [0, 0, "p"], ANIMAL: [0, 0, "p"] }),
  };
  it("Aventura: idioma pelo prefixo; data desconhecida; só palavras do catálogo; idempotente", () => {
    const wf = {
      "vila-1": ["casa", "inexistente"],
      "aldea-2": ["danar"],
      "village-1": ["cat"],
      "casual-animais-1": ["gato"],
    };
    const b = migrateAdventure(undefined, wf, cats);
    expect(b.words.pt).toEqual({ CASA: [0, "a:vila-1"] });
    expect(b.words.es).toEqual({ DAÑAR: [0, "a:aldea-2"] });
    expect(b.words.en).toEqual({ CAT: [0, "a:village-1"] });
    expect(b.migrated).toEqual({ adv: 1 });
    expect(migrateAdventure(b, { "vila-1": ["gato"] }, cats)).toBe(b);
  });
  it("Torre: só entra no idioma cuja grade contém todas as palavras; ambíguo fica de fora", () => {
    const grids: Record<string, string[]> = {
      "pt-6-1": ["CASA", "ANIMAL"],
      "es-6-1": ["CASA", "ANIMAL"], // igual ao pt: ambíguo
      "pt-7-1": ["GATO", "ANIMAL"],
      "es-7-1": ["SOL"],
      "en-7-1": ["ANIMAL"],
    };
    const gridOf = (l: string, f: number, a: number) => {
      const g = grids[`${l}-${f}-${a}`];
      return g ? { words: g.map((answer) => ({ answer })) } : undefined;
    };
    const b = migrateTower(
      undefined,
      { "torre-6-1": ["casa", "animal"], "torre-7-1": ["gato", "animal"] },
      gridOf,
      cats,
    );
    expect(b.words.pt).toEqual({ GATO: [0, "t:7"], ANIMAL: [0, "t:7"] });
    expect(b.words.es).toBeUndefined();
    expect(b.migrated).toEqual({ tower: 1 });
    // Sem semente (sem como reconstruir): nada entra, mas a parte termina.
    expect(
      migrateTower(undefined, { "torre-6-1": ["casa"] }, undefined, cats).words,
    ).toEqual({});
  });
  it("presente só depois das duas partes; cobre marcos até o número migrado; naturais seguem pagando", () => {
    const keys = Object.keys(many(60));
    const c = cat("pt", many(60));
    let b = recordBookWords(
      undefined,
      "pt",
      keys.slice(0, 30),
      "a:vila-1",
      0,
    ).book;
    b = recordBookWords(b, "pt", keys.slice(30, 52), "a:vila-2", 340).book; // naturais (pendente)
    b = { ...b, migrated: { adv: 1 } };
    expect(finalizeMigration(b, { pt: c })).toBe(b); // Torre ainda não terminou
    b = { ...b, migrated: { adv: 1, tower: 1 } };
    const f = refreshEarned(finalizeMigration(b, { pt: c }), c)!;
    expect(f.gift).toEqual({ coins: 10, covers: { pt: 30 } });
    expect(f.claimed).toEqual(["pt:m:10", "pt:m:25", "pt:m:5"]);
    expect(f.earned).toContain("pt:m:50"); // alcançado com as naturais: paga normalmente
    expect(finalizeMigration(f, { pt: c })).toBe(f); // uma vez só
    expect(giftCoins(1000)).toBe(200);
  });
});

describe("partida grava no livro", () => {
  const puzzle = levels[0];
  const engine = new PuzzleEngine(puzzle);
  const ctx = {
    engine,
    puzzleId: puzzle.id,
    sessionKey: "k",
    daily: false,
    casual: false,
    date: "2026-12-13",
    lang: "pt" as const,
  };
  const close = (s: Session, i: number, who: Owner): Session => {
    const cells = positions(puzzle.words[i]).map((c) => c.key);
    const owners = { ...s.owners };
    for (const k of cells) if (!s.locked.includes(k)) owners[k] = who;
    return { ...s, locked: [...new Set([...s.locked, ...cells])], owners };
  };
  const player = (patch: Partial<Player> = {}): Player => ({
    ...structuredClone(initialPlayer),
    ...patch,
  });
  afterEach(() => setBookCatalog("pt", undefined));

  it("palavra do jogador entra; do rival não; Casual e duelo não; refazer não duplica", () => {
    const start = engine.start("seed", "facil");
    let p = settleSession(
      player({ sessions: { k: start } }),
      close(start, 0, "p"),
      0,
      ctx,
    );
    const w = puzzle.words[0].answer;
    expect(p.book!.words.pt![w]).toEqual([347, `a:${puzzle.id}`]);
    p = settleSession(p, p.sessions.k, 0, ctx);
    expect(Object.keys(p.book!.words.pt!)).toEqual([w]);
    const rival = settleSession(
      player({ sessions: { k: start } }),
      close(start, 0, "ai"),
      0,
      ctx,
    );
    expect(rival.book).toBeUndefined();
    const casual = settleSession(
      player({ sessions: { k: start } }),
      close(start, 0, "p"),
      0,
      { ...ctx, casual: true },
    );
    expect(casual.book).toBeUndefined();
    const online = settleSession(
      player({ sessions: { k: start } }),
      close(start, 0, "p"),
      0,
      { ...ctx, casual: true, online: true },
    );
    expect(online.book).toBeUndefined();
  });
  it("erro no livro não muda moedas, estrelas nem wordsFound", () => {
    const start = engine.start("seed", "facil");
    const broken = { v: 1, words: null } as unknown as BookState;
    const ok = settleSession(
      player({ sessions: { k: start } }),
      close(start, 0, "p"),
      0,
      ctx,
    );
    const bad = settleSession(
      player({ sessions: { k: start }, book: broken }),
      close(start, 0, "p"),
      0,
      ctx,
    );
    expect(bad.book).toBe(broken);
    expect({ ...bad, book: undefined }).toEqual({ ...ok, book: undefined });
  });
  it("com o catálogo carregado, o marco de 5 vira 'alcançado' na hora", () => {
    setBookCatalog("pt", ptCatalog as unknown as BookCatalog);
    let s = engine.start("seed", "facil");
    let p = player({ sessions: { k: s } });
    for (let i = 0; i < 5; i++) {
      const n = close(p.sessions.k, i, "p");
      p = settleSession(p, n, 0, ctx);
      s = n;
    }
    expect(p.book!.earned).toContain("pt:m:5");
  });
});

describe("catálogo gerado", () => {
  const eligible = (
    lv: { words: { answer: string }[] }[],
    vars: Record<string, unknown[]>,
    tw: Record<string, { words: { answer: string }[] }[]>,
  ) => {
    const out = new Set<string>();
    for (const l of lv) for (const w of l.words) out.add(w.answer);
    for (const list of Object.values(vars))
      for (const v of list)
        for (const w of (Array.isArray(v)
          ? v
          : (v as { words: { answer: string }[] }).words) as {
          answer: string;
        }[])
          out.add(w.answer);
    for (const g of Object.values(tw))
      for (const p of g) for (const w of p.words) out.add(w.answer);
    return out;
  };
  const cases = [
    ["pt", ptCatalog, pt, ptVariants, ptTower],
    ["es", esCatalog, es, esVariants, esTower],
    ["en", enCatalog, en, enVariants, enTower],
    ["fr", frCatalog, fr, frVariants, frTower],
  ] as const;
  for (const [lang, c, lv, vars, tw] of cases)
    it(`${lang}: toda resposta elegível está classificada, sem coleção inválida`, () => {
      const catalog = c as unknown as BookCatalog;
      const words = eligible(lv as never, vars as never, tw as never);
      for (const w of words)
        expect(catalog.words[canonical(lang, w)], w).toBeDefined();
      for (const [k, [col, r, clue]] of Object.entries(catalog.words)) {
        expect(k).toBe(bookKey(k));
        expect(catalog.collections[col], k).toBeDefined();
        expect(r >= 0 && r <= 4, k).toBe(true);
        expect(clue, k).toBeTruthy();
      }
      // Raridade perto da referência (±6 pontos), sem forçar.
      const n = Object.keys(catalog.words).length;
      const share = (r: number) =>
        Object.values(catalog.words).filter((w) => w[1] === r).length / n;
      [0.45, 0.3, 0.15, 0.07, 0.03].forEach((t, r) =>
        expect(Math.abs(share(r) - t)).toBeLessThan(0.06),
      );
    });
});

describe("economia", () => {
  const done = { adv: 1, tower: 1 } as const;
  const withBook = (book: Partial<BookState>, coins = 100) => ({
    coins,
    book: { ...emptyBook(), migrated: done, ...book } as BookState,
  });
  it("valores dos marcos", () => {
    expect(
      [5, 10, 25, 50, 75, 100, 125, 150].map(
        (n) => bookReward(`pt:m:${n}`)?.coins,
      ),
    ).toEqual([10, 20, 20, 20, 20, 50, 20, 20]);
    expect(bookReward("pt:m:110")).toBeUndefined();
    expect(bookReward("es:c:animals")?.coins).toBe(100);
    expect(bookReward("en:first:epic")?.coins).toBe(30);
    expect(bookReward("en:first:legendary")?.coins).toBe(60);
  });
  it("resgatar paga uma vez; clique repetido não paga de novo", () => {
    let p = withBook({ earned: ["pt:m:5", "pt:m:10"] });
    p = claimBookReward(p, "pt:m:5", true);
    p = claimBookReward(p, "pt:m:5", true);
    expect(p.coins).toBe(110);
    expect(claimableRewards(p.book).map((r) => r.id)).toEqual(["pt:m:10"]);
  });
  it("livro desligado não paga; migração pendente não libera nada", () => {
    const p = withBook({ earned: ["pt:m:5"] });
    expect(claimBookReward(p, "pt:m:5", false)).toBe(p);
    const pending = withBook({ earned: ["pt:m:5"], migrated: { adv: 1 } });
    expect(claimableRewards(pending.book)).toEqual([]);
    expect(claimBookReward(pending, "pt:m:5", true)).toBe(pending);
  });
  it("presente: aparece uma vez, paga o valor gravado e congela", () => {
    let p = withBook({ gift: { coins: 120, covers: { pt: 300 } } });
    expect(claimableRewards(p.book)[0]).toMatchObject({
      id: "welcome",
      coins: 120,
    });
    p = claimBookReward(p, "welcome", true);
    p = claimBookReward(p, "welcome", true);
    expect(p.coins).toBe(220);
    expect(p.book.gift).toEqual({
      coins: 120,
      covers: { pt: 300 },
      claimed: true,
    });
    // Merge com um aparelho que calculou outro valor e não resgatou: fica o pago.
    const other = withBook({ gift: { coins: 200, covers: { pt: 500 } } }).book;
    expect(mergeBook(p.book, other)!.gift!.coins).toBe(120);
    expect(claimableRewards(mergeBook(p.book, other))).toEqual([]);
  });
  it("marco coberto pelo presente não aparece para resgate", () => {
    const keys = Object.keys(many(40));
    const c = cat("pt", many(40));
    let b = recordBookWords(
      undefined,
      "pt",
      keys.slice(0, 30),
      "a:vila-1",
      0,
    ).book;
    b = refreshEarned(
      finalizeMigration({ ...b, migrated: done }, { pt: c }),
      c,
    )!;
    expect(claimableRewards(b).map((r) => r.id)).toEqual(["welcome"]);
  });
  it("nível começa em 1, sobe a cada 50; títulos por faixa", () => {
    expect(readerLevel(0)).toMatchObject({ level: 1, title: 0, missing: 50 });
    expect(readerLevel(49)).toMatchObject({ level: 1, title: 0, missing: 1 });
    expect(readerLevel(50)).toMatchObject({ level: 2, title: 1, into: 0 });
    expect(readerLevel(300).title).toBe(3);
    expect(readerLevel(999).title).toBe(6);
    expect(readerLevel(1000).title).toBe(7);
    // Todos os títulos alcançáveis em todos os idiomas.
    for (const c of [ptCatalog, esCatalog, enCatalog, frCatalog])
      expect(
        Object.keys((c as unknown as BookCatalog).words).length,
      ).toBeGreaterThanOrEqual(READER_TITLES[7]);
  });
  it("textos dos títulos e coleções existem nos três idiomas", () => {
    for (const l of ["pt", "en", "es", "fr"] as const) {
      setLang(l);
      expect(bookT.readerTitles).toHaveLength(READER_TITLES.length);
      expect(bookT.rarities).toHaveLength(5);
      for (const c of (ptCatalog as unknown as BookCatalog).collections)
        expect(bookT.collections[c], `${l}:${c}`).toBeTruthy();
    }
    setLang("pt");
  });
});

describe("flag", () => {
  afterEach(() => localStorage.removeItem("wordquest.book"));
  it("ligado de fábrica; desliga no aparelho de teste", async () => {
    const { bookEnabled } = await import("../services/featureFlags");
    expect(bookEnabled()).toBe(true);
    localStorage.setItem("wordquest.book", "0");
    expect(bookEnabled()).toBe(false);
  });
});

describe("próximo objetivo", () => {
  it("marco perto; nunca 'faltam 0'; coleção quase completa; senão o nível", () => {
    const c = cat("pt", many(60));
    const keys = Object.keys(c.words);
    const at = (n: number) =>
      recordBookWords(undefined, "pt", keys.slice(0, n), "a:vila-1", 5).book;
    expect(nextBookGoal(at(0), c)).toEqual({
      kind: "m",
      remaining: 5,
      coins: 10,
    });
    expect(nextBookGoal(at(5), c)).toEqual({
      kind: "m",
      remaining: 5,
      coins: 20,
    });
    expect(nextBookGoal(at(25), c)).toMatchObject({
      kind: "level",
      remaining: 25,
      level: 2,
    });
    // Animais 2/3 e Alimentos 11/20: 13 palavras, marco de 25 longe (12) → coleção quase completa.
    const food = Object.fromEntries(
      Object.keys(many(20, "F")).map((w) => [
        w,
        [1, 0, "p"] as [number, number, string],
      ]),
    );
    const small = cat("pt", {
      GATO: [0, 0, "p"],
      RATO: [0, 0, "p"],
      LEAO: [0, 0, "p"],
      ...food,
    });
    const b = recordBookWords(
      undefined,
      "pt",
      ["GATO", "RATO", ...Object.keys(food).slice(0, 11)],
      "a:vila-1",
      5,
    ).book;
    expect(nextBookGoal(b, small)).toEqual({
      kind: "c",
      collection: "animals",
      remaining: 1,
    });
    for (let n = 0; n < 60; n++)
      expect(nextBookGoal(at(n), c)!.remaining).toBeGreaterThan(0);
    expect(nextBookGoal(at(60), c)).toBeUndefined();
  });
});
