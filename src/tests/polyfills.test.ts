import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installAt } from "../polyfills";
import { OPPONENTS } from "../game/opponents";

const protos = [Array.prototype, String.prototype] as object[];
const native = protos.map((p) => Object.getOwnPropertyDescriptor(p, "at")!);
const restore = () =>
  protos.forEach((p, i) => Object.defineProperty(p, "at", native[i]));

describe("navegador sem .at()", () => {
  beforeEach(() => {
    for (const p of protos) delete (p as { at?: unknown }).at;
  });
  afterEach(restore);

  it("instala o método com o mesmo resultado do nativo", () => {
    expect(() => [1].at(-1)).toThrow(TypeError);
    installAt();
    const got = [
      [1, 2, 3].at(-1),
      [1, 2, 3].at(0),
      [1, 2, 3].at(3),
      [1, 2, 3].at(-4),
      [1, 2, 3].at(1.9),
      [1, 2, 3].at(NaN),
      ([] as number[]).at(-1),
      "abc".at(-1),
    ];
    const keys = Object.keys([1]);
    restore();
    expect(got).toEqual([3, 1, undefined, undefined, 2, 1, undefined, "c"]);
    // Não aparece ao percorrer listas.
    expect(keys).toEqual(["0"]);
  });

  it("não troca o método de quem já tem", () => {
    restore();
    installAt();
    expect(Array.prototype.at).toBe(native[0].value);
  });

  it("o nome do rival sai certo", () => {
    installAt();
    const last = OPPONENTS[0].name.split(" ").at(-1);
    restore();
    expect(last).toBe(OPPONENTS[0].name.split(" ").pop());
  });
});
