import { afterEach, describe, expect, it } from "vitest";
import {
  hasHosts,
  matchesSize,
  replaceHas,
  resolveContainers,
} from "../web/legacyCss";

// Navegador sem @container e :has() também usa o layout deitado (pedido do dono, 22/12/2026).
const stage = { w: 947, h: 450 };

describe("condições de tamanho", () => {
  it("lê as duas escritas e a orientação", () => {
    expect(matchesSize("(max-height: 540px)", stage)).toBe(true);
    expect(matchesSize("(height<=540px) and (width>=540px)", stage)).toBe(true);
    expect(matchesSize("(height>=541px)", stage)).toBe(false);
    expect(matchesSize("(width>=64rem)", stage)).toBe(false);
    expect(matchesSize("(orientation:landscape)", stage)).toBe(true);
    expect(matchesSize("(orientation:portrait)", stage)).toBe(false);
  });
  it("entende or e parênteses", () => {
    expect(
      matchesSize(
        "((width<=300px) and (height<=540px)) or ((width>=900px))",
        stage,
      ),
    ).toBe(true);
    expect(matchesSize("(width<=300px) or (height>=700px)", stage)).toBe(false);
  });
});

describe("regras de contêiner", () => {
  const css =
    "@container vp (height<=540px){a{b:c}}@container (width>=560px){d{e:f}}";
  it("ligam no palco e desligam fora dele", () => {
    expect(resolveContainers(css, stage, { w: 400, h: 450 })).toBe(
      "@media all{a{b:c}}@media not all{d{e:f}}",
    );
    expect(resolveContainers(css, null, { w: 600, h: 450 })).toBe(
      "@media not all{a{b:c}}@media all{d{e:f}}",
    );
  });
});

describe(":has()", () => {
  afterEach(() => (document.body.innerHTML = ""));

  it("vira atributo, sem mexer no @supports nem na especificidade zero", () => {
    const args: string[] = [];
    expect(
      replaceHas(
        "@supports not selector(:has(a)){x{y:z}}.a:not(:has(:where(.p))) .b,.c:has(>.d:not(.e)){f:g}.h:has(.p){i:j}",
        args,
      ),
    ).toBe(
      "@supports not selector(:has(a)){x{y:z}}.a:not(:where([data-has-0])) .b,.c[data-has-1]{f:g}.h[data-has-0]{i:j}",
    );
    expect(args).toEqual([".p", ">.d:not(.e)"]);
  });

  it("acha os mesmos elementos que o navegador acharia", () => {
    document.body.innerHTML =
      '<main id="m"><i id="s"></i><div id="d" class="x"><p class="y"><b class="z"></b></p></div></main>';
    const ids = (arg: string) =>
      [...hasHosts(arg, document)].map((e) => e.id || e.tagName).sort();
    expect(ids(".z")).toEqual(["BODY", "HTML", "P", "d", "m"]);
    expect(ids(">.y")).toEqual(["d"]);
    expect(ids(">.x .z")).toEqual(["m"]);
    expect(ids("+.x .z")).toEqual(["s"]);
    expect(ids("~.x")).toEqual(["s"]);
    expect(ids("+.x .q")).toEqual([]);
    expect(ids(">.q,>.y")).toEqual(["d"]);
  });
});
