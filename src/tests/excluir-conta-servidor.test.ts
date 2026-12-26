import { describe, expect, it } from "vitest";
import {
  deletePlayer,
  gameWithout,
  goneName,
  ownPaths,
  roomWithout,
} from "../../functions/accountDelete.js";
import { createNode, joinNode } from "../../functions/builderOnline.js";
import { utcDate } from "../../functions/dailyRank.js";
import { previousWeek, weekOf } from "../../functions/league.js";
import { wonByForfeitOf } from "../game/online";

const me = { uid: "eu", name: "Ana", avatar: "coruja", frame: "ouro" };
const rival = { uid: "rival", name: "Bia", avatar: "gato" };
const room = (over = {}) => ({
  code: "ABC234",
  lang: "pt",
  host: me,
  guest: rival,
  status: "playing",
  rev: 3,
  state: "{}",
  chat: { eu: { m: "oi", at: 1 }, rival: { m: "ola", at: 2 } },
  ...over,
});

describe("Partidas de quem excluiu a conta", () => {
  it("em jogo: o rival vence e o nome, o rosto e as mensagens somem", () => {
    const out = roomWithout(room(), "eu", 9)!;
    expect(wonByForfeitOf(out as never, "rival")).toBe(true);
    expect(out.host).toEqual({
      uid: "eu",
      name: "Jogador excluído",
      avatar: "jogador",
    });
    expect(out.guest).toEqual(rival);
    expect(out.chat).toEqual({ rival: { m: "ola", at: 2 } });
    expect(JSON.stringify(out)).not.toMatch(/Ana|coruja/);
  });
  it("terminada: só troca o nome, no idioma da sala", () => {
    const out = roomWithout(
      room({ status: "finished", lang: "es", host: rival, guest: me }),
      "eu",
      9,
    )!;
    expect(out.status).toBe("finished");
    expect(out.guest.name).toBe(goneName("es"));
  });
  it("sem mais ninguém: apaga a sala", () => {
    expect(
      roomWithout(room({ status: "waiting", guest: undefined }), "eu", 9),
    ).toBeNull();
  });
  it("desafio recebido: vira recusado", () => {
    const out = roomWithout(
      room({
        status: "waiting",
        host: rival,
        guest: undefined,
        invite: { uid: "eu", name: "Ana" },
      }),
      "eu",
      9,
    )!;
    expect(out).toMatchObject({ status: "abandoned", endedBy: "recusado" });
    expect(out.invite.name).toBe("Jogador excluído");
  });
  it("sala de outras pessoas não muda", () => {
    expect(roomWithout(room(), "outro", 9)).toBeUndefined();
  });
});

describe("Partidas do Construtor de quem excluiu a conta", () => {
  const waiting = () =>
    createNode({
      code: "ABC234",
      host: me,
      lang: "pt",
      preset: "normal",
      dictVersion: "v1",
      seed: "s",
    }).node;
  it("em jogo: o rival vence, com prêmio, e o nome some de tudo", () => {
    // O convidado começa: quem sai (o criador) não está na vez.
    const out = gameWithout(joinNode(waiting(), rival).node, "eu", 9)!;
    expect(out.meta.status).toBe("finished");
    expect(out.rewards.rival.outcome).toBe("win");
    expect(out.public.status).toBe("finished");
    expect(JSON.stringify(out)).not.toMatch(/Ana|coruja/);
    expect(out.public.json).toContain("Bia");
  });
  it("esperando alguém: apaga", () => {
    expect(gameWithout(waiting(), "eu", 9)).toBeNull();
  });
});

it("os dados do jogador saem de um lugar por nó", () => {
  const paths = ownPaths("eu");
  expect(new Set(paths).size).toBe(paths.length);
  expect(paths).toContain("progress/eu");
  expect(paths.every((p) => p.endsWith("/eu"))).toBe(true);
});

type Json = Record<string, unknown>;
/** Banco em memória com as operações do Admin SDK que a exclusão usa. */
function memoryDb(root: Json) {
  const keys = (path: string) => path.split("/").filter(Boolean);
  const read = (path: string) =>
    keys(path).reduce<unknown>((n, k) => (n as Json)?.[k], root) ?? null;
  const write = (path: string, value: unknown) => {
    const all = keys(path);
    const last = all.pop()!;
    let node = root;
    for (const k of all) {
      if (!node[k] && value === null) return;
      node = (node[k] ??= {}) as Json;
    }
    if (value === null) delete node[last];
    else node[last] = JSON.parse(JSON.stringify(value));
  };
  const snap = (value: unknown) => ({ val: () => value });
  return {
    ref: (path = "") => ({
      get: async () => snap(structuredClone(read(path))),
      update: async (map: Json) => {
        for (const [k, v] of Object.entries(map)) write(`${path}/${k}`, v);
      },
      transaction: async (fn: (v: unknown) => unknown) => {
        fn(null); // o Admin SDK chama primeiro sem cache
        const next = fn(structuredClone(read(path)));
        if (next !== undefined) write(path, next);
      },
      orderByChild: (child: string) => ({
        equalTo: (wanted: string) => ({
          get: async () =>
            snap(
              Object.fromEntries(
                Object.entries((read(path) ?? {}) as Json).filter(
                  ([, v]) =>
                    keys(child).reduce<unknown>(
                      (n, k) => (n as Json)?.[k],
                      v,
                    ) === wanted,
                ),
              ),
            ),
        }),
      }),
    }),
  };
}

describe("deletePlayer", () => {
  const now = Date.UTC(2026, 11, 26, 12);
  const week = weekOf(now);
  const last = previousWeek(week);
  const day = utcDate(now);
  const build = () => {
    const both = (v: unknown) => ({ eu: v, rival: v });
    const root: Json = {
      rooms: {
        ABC234: room(),
        DEF234: room({ host: rival, guest: undefined, status: "waiting" }),
      },
      lobby: { pt: { ABC234: { uid: "eu" }, DEF234: { uid: "rival" } } },
      friendRequests: { rival: { eu: { name: "Ana" }, x: { name: "Z" } } },
      gifts: { rival: { p1: { from: "eu" }, p2: { from: "x" } } },
      playLinks: { g1: { uid: "eu" }, g2: { uid: "rival" } },
      leagueSeat: {
        [week]: both({ tier: "prata", group: "pt-1" }),
        [last]: both({ tier: "bronze", group: "pt-2" }),
      },
      leagues: {
        [week]: { prata: { "pt-1": both({ xp: 5 }) } },
        [last]: { bronze: { "pt-2": both({ xp: 5 }) } },
      },
      dailyRun: { pt: { [day]: both({ startedAt: 1 }) } },
      dailyRank: { pt: { [day]: both({ score: 9 }) } },
      dailyRankAudit: {
        pt: { [day]: { 0: { uid: "rival" }, 1: { uid: "eu" } } },
      },
      coinPurchases: { o1: { uid: "eu", coins: 100 } },
    };
    for (const path of [...ownPaths("eu"), ...ownPaths("rival")])
      path.split("/").reduce<Json>((n, k, i, a) => {
        n[k] ??= i === a.length - 1 ? { dado: 1 } : {};
        return n[k] as Json;
      }, root);
    // Quem o bloqueou, quem o denunciou e quem ele denunciou.
    root.blocks = { eu: { x: {} }, rival: { eu: {}, x: {} } };
    root.reports = { eu: { x: {} }, rival: { eu: {}, x: {} } };
    root.friends = { eu: { rival: {}, x: {} }, rival: { eu: {}, x: {} } };
    (root.temaIA as Json).log = { l1: { uid: "eu" }, l2: { uid: "rival" } };
    return root;
  };

  it("não sobra nada do jogador além da partida do rival e do comprovante de compra", async () => {
    const root = build();
    const before = structuredClone(root);
    let removed = false;
    const res = await deletePlayer(
      memoryDb(root),
      "eu",
      async () => {
        removed = true;
      },
      now,
    );
    expect(res.matches).toBe(1);
    expect(removed).toBe(true);
    const { rooms, coinPurchases, ...rest } = root as never as {
      rooms: Record<string, Json>;
      coinPurchases: Json;
    };
    expect(JSON.stringify(rest)).not.toMatch(/"eu"/);
    expect(coinPurchases).toEqual(before.coinPurchases);
    expect(rooms.ABC234).toMatchObject({ status: "abandoned", left: "eu" });
    // Os outros continuam com tudo o que é deles.
    expect(rooms.DEF234).toEqual((before.rooms as Json).DEF234);
    for (const path of ownPaths("rival"))
      expect(
        path.split("/").reduce<unknown>((n, k) => (n as Json)?.[k], root),
        path,
      ).toBeDefined();
    expect(root.friends).toEqual({ rival: { x: {} } });
    expect(root.blocks).toEqual({ rival: { x: {} } });
    expect(root.reports).toEqual({ rival: { x: {} } });
    expect(root.gifts).toMatchObject({ rival: { p2: { from: "x" } } });
    expect(root.playLinks).toEqual({ g2: { uid: "rival" } });
    expect(root.dailyRank).toEqual({ pt: { [day]: { rival: { score: 9 } } } });
  });

  it("se a conta não pôde ser removida, o erro chega a quem chamou", async () => {
    await expect(
      deletePlayer(
        memoryDb(build()),
        "eu",
        async () => {
          throw new Error("auth");
        },
        now,
      ),
    ).rejects.toThrow("auth");
  });
});
