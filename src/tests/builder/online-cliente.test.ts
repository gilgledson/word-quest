/** Cliente do duelo online: reenvio após queda de rede usa o MESMO moveId (o servidor não repete). */
import { describe, expect, it, vi } from "vitest";

const sent: unknown[] = [];
let failures = 1;
vi.mock("firebase/functions", () => ({
  getFunctions: () => ({}),
  httpsCallable: () => async (data: unknown) => {
    sent.push(data);
    if (failures-- > 0)
      throw Object.assign(new Error("rede"), { code: "functions/unavailable" });
    return { data: { ok: true } };
  },
}));
vi.mock("../../services/firebaseUser", () => ({
  firebaseUid: async () => "eu",
}));
vi.mock("../../services/firebaseApp", () => ({ firebaseApp: () => ({}) }));

describe("ações online", () => {
  it("queda de rede: reenvia com o mesmo moveId, rev e seq", async () => {
    const { actBuilder } = await import("../../services/builderOnline");
    const r = await actBuilder({
      code: "ABC234",
      type: "pass",
      moveId: "m-123456789",
      expectedRev: 4,
      seq: 3,
    });
    expect(r.ok).toBe(true);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toEqual(sent[1]);
  });

  it("erro de regra (não é de rede) não reenvia", async () => {
    sent.length = 0;
    failures = 0;
    const mod = await import("firebase/functions");
    vi.spyOn(mod, "httpsCallable").mockImplementation((() =>
      async (data: unknown) => {
        sent.push(data);
        throw Object.assign(new Error("not_your_turn"), {
          code: "functions/failed-precondition",
        });
      }) as never);
    const { actBuilder } = await import("../../services/builderOnline");
    const r = await actBuilder({
      code: "ABC234",
      type: "pass",
      moveId: "m-987654321",
      expectedRev: 4,
      seq: 3,
    });
    expect(r).toEqual({ ok: false, error: "not_your_turn" });
    expect(sent).toHaveLength(1);
  });
});
