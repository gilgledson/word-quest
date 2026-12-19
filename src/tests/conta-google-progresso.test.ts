import { describe, expect, it } from "vitest";
import rules from "../../database.rules.json";
import { playLinkAction } from "../../functions/account.js";
import { DEVICE_KEYS, playerForAccount } from "../game/accountSwitch";
import {
  EXCLUDED_KEYS,
  fromNode,
  isBlankProgress,
  mergeProgress,
  PROGRESS_KEYS,
  toNode,
  toProgress,
} from "../game/progressSync";
import { playSaveAllowed } from "../services/accountLink";
import { initialPlayer, type Player } from "../services/repository";

const base = (over: Partial<Player> = {}): Player => ({
  ...initialPlayer,
  name: "Ana",
  ...over,
});

describe("Progresso não econômico na conta", () => {
  const rich = base({
    coins: 2500,
    stars: { "v-1": 3, "v-2": 2 },
    wordsFound: { "v-1": ["casa", "sol"] },
    achievements: ["primeira_vitoria"],
    chestsOpened: 2,
    avatars: ["viking"],
    frames: ["ouro"],
    frame: "ouro",
    items: { curinga: 3 },
    iapOrders: ["GPA.1"],
    starterBought: true,
    videoHints: 4,
    rewarded: { date: "2026-12-19", count: 2 } as Player["rewarded"],
    streak: { last: "2026-12-19", count: 5, best: 5 },
    offerUntil: 123,
  });

  it("nunca leva moedas, itens, compras, sequência nem prazos", () => {
    const save = toProgress(rich) as Record<string, unknown>;
    for (const k of EXCLUDED_KEYS) expect(save[k]).toBeUndefined();
    expect(save.items).toBeUndefined();
    expect(save.stars).toEqual({ "v-1": 3, "v-2": 2 });
    expect(save.achievements).toEqual(["primeira_vitoria"]);
  });

  it("avatar pago não acompanha a conta (seria usar sem ter comprado)", () => {
    expect(toProgress(base({ avatar: "viking" })).avatar).toBeUndefined();
    expect(toProgress(base({ avatar: "jogador" })).avatar).toBe("jogador");
  });

  it("juntar não muda nada econômico do aparelho, mesmo com a conta cheia", () => {
    const device = base({ coins: 40, stars: { "v-1": 1 } });
    const merged = mergeProgress(device, toProgress(rich));
    expect(merged.coins).toBe(40);
    expect(merged.avatars).toBeUndefined();
    expect(merged.frames).toBeUndefined();
    expect(merged.items).toBeUndefined();
    expect(merged.iapOrders).toBeUndefined();
    expect(merged.starterBought).toBeUndefined();
    expect(merged.videoHints).toBeUndefined();
    expect(merged.streak).toBeUndefined();
    // e recebe o progresso (maior / união)
    expect(merged.stars).toEqual({ "v-1": 3, "v-2": 2 });
    expect(merged.wordsFound["v-1"]).toEqual(["casa", "sol"]);
  });

  it("marcadores de recompensa resgatada só crescem (bloqueiam pagar de novo)", () => {
    const device = base({ achievements: [], chestsOpened: 0 });
    const merged = mergeProgress(device, toProgress(rich));
    expect(merged.achievements).toContain("primeira_vitoria");
    expect(merged.chestsOpened).toBe(2);
  });

  it("nunca diminui e é idempotente (repetir a junção não muda nada)", () => {
    const device = base({ stars: { "v-1": 3, "v-9": 1 } });
    const weaker = toProgress(base({ stars: { "v-1": 1 } }));
    const once = mergeProgress(device, weaker);
    expect(once.stars).toEqual({ "v-1": 3, "v-9": 1 });
    expect(mergeProgress(once, weaker)).toEqual(once);
  });

  it("dois aparelhos chegam ao mesmo progresso em qualquer ordem", () => {
    const a = base({ stars: { "v-1": 3 }, wordsFound: { x: ["a"] } });
    const b = base({ stars: { "v-2": 2 }, wordsFound: { x: ["b"] } });
    const ab = mergeProgress(a, toProgress(b));
    const ba = mergeProgress(b, toProgress(a));
    expect(ab.stars).toEqual(ba.stars);
    expect([...ab.wordsFound.x].sort()).toEqual([...ba.wordsFound.x].sort());
  });

  it("o banco devolve o mesmo progresso; campo econômico gravado à força é ignorado", () => {
    const node = toNode(toProgress(rich), 1);
    expect(fromNode(node)).toEqual(toProgress(rich));
    const forged = {
      ...node,
      coins: "999999",
      avatars: '["viking"]',
      stars: '{"v-1": 99}',
    };
    const read = fromNode(forged) as Record<string, unknown>;
    expect(read.coins).toBeUndefined();
    expect(read.avatars).toBeUndefined();
    expect(read.stars).toEqual({ "v-1": 3 }); // estrelas limitadas a 3
    expect(fromNode({ v: 2 })).toBeUndefined();
    expect(fromNode(null)).toBeUndefined();
    expect(fromNode({ v: 1, at: 1, stars: "{quebrado" })).toEqual({ v: 1 });
  });

  it("as regras do banco aceitam exatamente os campos do progresso", () => {
    const allowed = Object.keys(
      (rules as { rules: { progress: { $uid: object } } }).rules.progress.$uid,
    ).filter((k) => !k.startsWith(".") && !k.startsWith("$"));
    expect(new Set(allowed)).toEqual(new Set(["v", "at", ...PROGRESS_KEYS]));
    for (const k of EXCLUDED_KEYS) expect(allowed).not.toContain(k);
  });

  it("visitante sem progresso não precisa de pergunta antes de entrar na conta", () => {
    expect(isBlankProgress(base())).toBe(true);
    expect(isBlankProgress(base({ stars: { "v-1": 1 } }))).toBe(false);
  });
});

describe("Troca de conta Google num aparelho (sem mesclar)", () => {
  const deviceA = base({
    name: "Visitante",
    coins: 900,
    stars: { "v-1": 3, "v-2": 3 },
    avatars: ["viking"],
    sound: false,
    highContrast: true,
    playGames: { name: "Play A" },
  });
  const progressB = toProgress(base({ name: "Bia", stars: { "v-5": 2 } }));

  it("sem cópia da conta B neste aparelho: começa como jogador novo + progresso de B", () => {
    const next = playerForAccount(
      deviceA,
      { uid: "B", google: { email: "b@x" } },
      { fresh: base({ name: "Jogador" }), progress: progressB, now: 5 },
    );
    expect(next.stars).toEqual({ "v-5": 2 }); // nada das fases de A
    expect(next.coins).toBe(initialPlayer.coins); // moedas de A não passam
    expect(next.avatars).toBeUndefined();
    expect(next.account).toEqual({ uid: "B", google: { email: "b@x" }, at: 5 });
    // ajustes do aparelho continuam
    expect(next.sound).toBe(false);
    expect(next.highContrast).toBe(true);
    expect(next.playGames).toEqual({ name: "Play A" });
  });

  it("com cópia da conta B neste aparelho: volta a carteira dela (são os próprios dados)", () => {
    const backupB = base({
      coins: 321,
      avatars: ["robo"],
      stars: { "v-5": 1 },
    });
    const next = playerForAccount(
      deviceA,
      { uid: "B" },
      { fresh: base(), backup: backupB, progress: progressB },
    );
    expect(next.coins).toBe(321);
    expect(next.avatars).toEqual(["robo"]);
    expect(next.stars).toEqual({ "v-5": 2 });
  });

  it("todos os ajustes do aparelho são preservados", () => {
    const next = playerForAccount(deviceA, { uid: "B" }, { fresh: base() });
    for (const k of DEVICE_KEYS) expect(next[k]).toEqual(deviceA[k]);
  });
});

describe("Play Games × conta Google", () => {
  it("conta com Google nunca é trocada pelo Play Games (conflito)", () => {
    expect(
      playLinkAction({ linked: "A", caller: "B", callerHasGoogle: true }),
    ).toBe("conflict");
  });
  it("contas sem Google seguem a regra de sempre", () => {
    expect(
      playLinkAction({
        linked: "A",
        caller: "B",
        callerHasGoogle: false,
        keep: () => "caller",
      }),
    ).toBe("keep-caller");
    expect(
      playLinkAction({
        linked: "A",
        caller: "B",
        callerHasGoogle: false,
        keep: () => "linked",
      }),
    ).toBe("switch");
  });
  it("sem ligação ou mesma conta: liga", () => {
    expect(
      playLinkAction({ linked: null, caller: "B", callerHasGoogle: true }),
    ).toBe("link");
    expect(
      playLinkAction({ linked: "B", caller: "B", callerHasGoogle: true }),
    ).toBe("link");
  });
  it("Jogos salvos do Play Games só se juntam à conta Google dona do Play Games", () => {
    expect(playSaveAllowed(false, "failed")).toBe(true); // sem Google: como sempre
    expect(playSaveAllowed(true, "owner")).toBe(true);
    expect(playSaveAllowed(true, "conflict")).toBe(false);
    expect(playSaveAllowed(true, "failed")).toBe(false);
    expect(playSaveAllowed(true, "skipped")).toBe(false);
  });
});
