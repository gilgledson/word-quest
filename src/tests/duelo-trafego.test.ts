import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Duelo por turnos baixando menos do banco (cobrado por download): a jogada grava só o que muda, a
 * lista "Minhas partidas" ouve só o resumo da sala, e a Function mantém esse resumo.
 */
/** Firebase de mentira: guarda os ouvintes de cada caminho e o que foi gravado ou apagado. */
const fb = vi.hoisted(() => {
  const listeners = new Map<
    string,
    ((snap: { val: () => unknown }) => void)[]
  >();
  const log: string[] = [];
  const update = vi.fn(async (_r: { path: string }, _v: unknown) => {});
  return {
    update,
    listeners,
    log,
    fire(path: string, value: unknown) {
      for (const l of listeners.get(path) ?? []) l({ val: () => value });
    },
  };
});
vi.mock("../services/firebaseApp", () => ({ firebaseApp: () => ({}) }));
vi.mock("firebase/auth", () => ({
  getAuth: () => ({}),
  signInAnonymously: async () => ({ user: { uid: "eu" } }),
}));
vi.mock("firebase/database", () => ({
  getDatabase: () => ({}),
  ref: (_db: unknown, path: string) => ({ path }),
  onValue: (
    r: { path: string },
    cb: (snap: { val: () => unknown }) => void,
  ) => {
    fb.listeners.set(r.path, [...(fb.listeners.get(r.path) ?? []), cb]);
    return () =>
      fb.listeners.set(
        r.path,
        (fb.listeners.get(r.path) ?? []).filter((x) => x !== cb),
      );
  },
  onDisconnect: (r: { path: string }) => ({
    remove: async () => void fb.log.push(`onDisconnect.remove ${r.path}`),
    cancel: async () => void fb.log.push(`onDisconnect.cancel ${r.path}`),
  }),
  set: async (r: { path: string }, v: unknown) =>
    void fb.log.push(`set ${r.path} ${String(v)}`),
  remove: async (r: { path: string }) => void fb.log.push(`remove ${r.path}`),
  get: vi.fn(),
  update: fb.update,
  runTransaction: vi.fn(),
}));

import { firebaseBackend } from "../services/onlineFirebase";
import { roomInfoOf, sweepAction, turnUid } from "../../functions/lib.js";
import type { OnlineRoom } from "../game/online";
import { boardPuzzles, startOnline } from "../game/online";
import { wagerResult } from "../features/onlineCleanup";
import { matchState } from "../game/online";

const flush = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => {
  fb.listeners.clear();
  fb.log.length = 0;
  fb.update.mockReset();
});

const grid = boardPuzzles("6x6")[0];
const fullRoom = (over: Partial<OnlineRoom> = {}): OnlineRoom => ({
  code: "ABC234",
  puzzleId: grid.id,
  grid,
  host: { uid: "gil", name: "Gil", avatar: "jogador" },
  guest: { uid: "bia", name: "Bia", avatar: "panda" },
  status: "playing",
  rev: 3,
  state: startOnline(grid.id, "ABC234:1", grid),
  createdAt: 1_000,
  updatedAt: 2_000,
  ...over,
});
/** A sala como fica no banco (estado e grade em texto), com chat e presença. */
const stored = (room: OnlineRoom) => ({
  ...room,
  state: JSON.stringify(room.state),
  grid: JSON.stringify(room.grid),
  chat: { gil: { m: "oi", at: 1 } },
  online: { gil: true },
});

describe("jogada: só o que muda vai para o servidor", () => {
  it("grava estado, número, situação e horário; nada da grade, do chat ou dos jogadores", async () => {
    const room = fullRoom();
    const next = { ...room, rev: 4, status: "playing" as const };
    expect(await firebaseBackend().play(next)).toBe(true);
    expect(fb.update).toHaveBeenCalledTimes(1);
    const [where, fields] = fb.update.mock.calls[0];
    expect(where).toEqual({ path: "rooms/ABC234" });
    expect(Object.keys(fields as object).sort()).toEqual([
      "rev",
      "state",
      "status",
      "updatedAt",
    ]);
    expect(fields).toMatchObject({ rev: 4, state: JSON.stringify(room.state) });
  });
  it("recusada pelas regras (outra jogada chegou antes): devolve false, sem erro", async () => {
    fb.update.mockRejectedValueOnce(
      new Error("PERMISSION_DENIED: Permission denied"),
    );
    expect(await firebaseBackend().play(fullRoom({ rev: 4 }))).toBe(false);
  });
  it("as regras só aceitam estado novo sobre a jogada anterior e com a partida em jogo", () => {
    const rules = JSON.parse(readFileSync("database.rules.json", "utf8"));
    const state = rules.rules.rooms.$code.state[".validate"];
    expect(state).toContain(
      "newData.parent().child('rev').val() === data.parent().child('rev').val() + 1",
    );
    expect(state).toContain(
      "data.parent().child('status').val() === 'playing'",
    );
    // Entrar na sala (o convidado começa) e criar continuam valendo.
    expect(state).toContain(
      "data.parent().child('status').val() === 'waiting'",
    );
    expect(state).toContain("!data.exists()");
    expect(rules.rules.roomInfo.$code[".read"]).toBe("auth != null");
    expect(rules.rules.roomInfo[".write"]).toBeUndefined();
    expect(rules.rules.roomInfo[".indexOn"]).toEqual(["status"]);
  });
});

describe("resumo da sala (Function)", () => {
  const room = fullRoom({
    state: {
      ...fullRoom().state,
      scores: { p: 12, ai: 30 },
      versus: { ...fullRoom().state.versus, turn: "ai" },
    },
  });
  it("leva só o que a lista e os prazos usam: centenas de bytes em vez da sala inteira", () => {
    const info = roomInfoOf(stored(room))!;
    expect(info).toMatchObject({
      code: "ABC234",
      status: "playing",
      rev: 3,
      turn: "ai",
      scores: { p: 12, ai: 30 },
      host: room.host,
      guest: room.guest,
      updatedAt: 2_000,
    });
    expect(info).not.toHaveProperty("state");
    expect(info).not.toHaveProperty("grid");
    expect(info).not.toHaveProperty("chat");
    expect(info).not.toHaveProperty("online");
    expect(JSON.stringify(info).length).toBeLessThan(
      JSON.stringify(stored(room)).length / 5,
    );
  });
  it("chat e presença não mudam o resumo (a Function não regrava)", () => {
    const before = stored(room);
    const after = { ...before, chat: { bia: { m: "boa", at: 2 } }, online: {} };
    expect(JSON.stringify(roomInfoOf(after))).toBe(
      JSON.stringify(roomInfoOf(before)),
    );
    expect(roomInfoOf(null)).toBeNull();
  });
  it("a conferência de prazos funciona com o resumo", () => {
    const info = roomInfoOf(stored(room));
    expect(turnUid(info)).toBe("bia");
    expect(sweepAction(info, 2_000 + 49 * 3_600_000, undefined)).toEqual({
      kind: "timeout",
      loser: "bia",
    });
  });
});

describe('lista "Minhas partidas": ouve só o resumo', () => {
  it("vez, prazo e resultado saem do resumo como da sala inteira", async () => {
    const room = fullRoom({
      status: "finished",
      state: { ...fullRoom().state, scores: { p: 40, ai: 25 } },
    });
    const seen: (OnlineRoom | null)[] = [];
    const stop = firebaseBackend().watchInfo!("ABC234", (r) => seen.push(r));
    fb.fire("roomInfo/ABC234", roomInfoOf(stored(room)));
    const fromInfo = seen.at(-1)!;
    expect(wagerResult(fromInfo, "gil")).toBe("win");
    expect(wagerResult(fromInfo, "bia")).toBe("loss");
    const playing = fullRoom();
    fb.fire("roomInfo/ABC234", roomInfoOf(stored(playing)));
    expect(matchState(seen.at(-1)!, "gil", 3_000)).toBe(
      matchState(playing, "gil", 3_000),
    );
    expect(matchState(seen.at(-1)!, "bia", 3_000)).toBe(
      matchState(playing, "bia", 3_000),
    );
    stop();
  });
  it("sala sem resumo ainda (de antes da mudança): lê a sala inteira uma vez", async () => {
    const { get } = await import("firebase/database");
    vi.mocked(get).mockResolvedValueOnce({
      val: () => stored(fullRoom()),
    } as never);
    const seen: (OnlineRoom | null)[] = [];
    firebaseBackend().watchInfo!("ABC234", (r) => seen.push(r));
    fb.fire("roomInfo/ABC234", null);
    await flush();
    expect(seen.at(-1)?.rev).toBe(3);
    expect(seen.at(-1)?.grid).toBeDefined();
  });
});
