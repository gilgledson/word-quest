/** Bloqueio e denúncia de jogador nas regras do banco (o app usa a partir da versão do iPhone). */
import { describe, expect, it } from "vitest";
import { canWrite } from "./regrasDoBanco";

const NOW = 1_000;
const face = { name: "Ana", avatar: "panda", at: NOW };
const block = { name: "Ana", at: NOW };
const gift = {
  from: "ana",
  name: "Ana",
  avatar: "panda",
  kind: "coins",
  amount: 50,
  msg: 0,
  at: NOW,
};
const room = (over = {}) => ({
  code: "QWE234",
  puzzleId: "p",
  host: { uid: "ana", name: "Ana", avatar: "panda" },
  status: "waiting",
  rev: 0,
  state: "{}",
  ...over,
});
const invited = room({ invite: { uid: "eu", name: "Gil" } });
const joined = (r: object) => ({
  ...r,
  guest: { uid: "eu", name: "Gil", avatar: "jogador" },
  status: "playing",
});

describe("bloqueio nas regras do banco", () => {
  const profiles = { eu: { name: "Gil" }, ana: { name: "Ana" } };
  const free = { profiles };
  const dbs = {
    "eu bloqueei a Ana": { profiles, blocks: { eu: { ana: block } } },
    "a Ana me bloqueou": { profiles, blocks: { ana: { eu: block } } },
  };
  it("sem bloqueio, tudo continua como antes", () => {
    expect(canWrite(free, "ana", "friendRequests/eu/ana", face)).toBe(true);
    expect(canWrite(free, "ana", "gifts/eu/presente1", gift)).toBe(true);
    expect(canWrite(free, "ana", "rooms/QWE234", invited)).toBe(true);
    expect(canWrite(free, "ana", "rooms/QWE234", room())).toBe(true);
    for (const r of [room(), invited])
      expect(
        canWrite({ rooms: { QWE234: r } }, "eu", "rooms/QWE234", joined(r)),
      ).toBe(true);
  });
  it.each(Object.entries(dbs))(
    "%s: nada de amizade, presente, convite nem entrada na sala",
    (_name, db) => {
      expect(canWrite(db, "ana", "friendRequests/eu/ana", face)).toBe(false);
      expect(canWrite(db, "ana", "gifts/eu/presente1", gift)).toBe(false);
      expect(canWrite(db, "ana", "rooms/QWE234", invited)).toBe(false);
      for (const r of [room(), invited])
        expect(
          canWrite(
            { ...db, rooms: { QWE234: r } },
            "eu",
            "rooms/QWE234",
            joined(r),
          ),
        ).toBe(false);
      // Sala aberta (sem convite) e partida que já começou seguem.
      expect(canWrite(db, "ana", "rooms/QWE234", room())).toBe(true);
      const playing = joined(room());
      expect(
        canWrite({ ...db, rooms: { QWE234: playing } }, "eu", "rooms/QWE234", {
          ...playing,
          status: "abandoned",
        }),
      ).toBe(true);
      // Tirar um pedido antigo ainda pode.
      expect(
        canWrite(
          { ...db, friendRequests: { eu: { ana: face } } },
          "ana",
          "friendRequests/eu/ana",
          null,
        ),
      ).toBe(true);
    },
  );
  it("só o dono mexe na própria lista de bloqueados", () => {
    expect(canWrite({}, "eu", "blocks/eu/ana", block)).toBe(true);
    expect(canWrite({}, "ana", "blocks/eu/ana", block)).toBe(false);
    expect(canWrite({}, "eu", "blocks/eu/eu", block)).toBe(false);
    expect(
      canWrite(dbs["eu bloqueei a Ana"], "ana", "blocks/eu/ana", null),
    ).toBe(false);
  });
  it("denúncia: em nome próprio, sobre outro, com motivo conhecido", () => {
    const row = {
      reason: "name",
      name: "Ana",
      from: "profile",
      lang: "pt",
      platform: "ios",
      at: NOW,
    };
    const to = "reports/ana/eu";
    expect(canWrite({}, "eu", to, row)).toBe(true);
    expect(canWrite({}, "outro", to, row)).toBe(false);
    expect(canWrite({}, "eu", "reports/eu/eu", row)).toBe(false);
    expect(canWrite({}, "eu", to, { ...row, reason: "x" })).toBe(false);
    expect(canWrite({}, "eu", to, { ...row, extra: 1 })).toBe(false);
    expect(canWrite({ reports: { ana: { eu: row } } }, "eu", to, null)).toBe(
      false,
    );
  });
});
