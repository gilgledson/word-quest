/**
 * Regras do Realtime Database para o Construtor (análise estática do database.rules.json: o emulador
 * não roda nesta máquina). No RTDB uma permissão dada num nó vale para todos os filhos e não pode ser
 * tirada mais embaixo, então conferimos o caminho inteiro de cada dado secreto.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

const rules = JSON.parse(fs.readFileSync("database.rules.json", "utf8")).rules;
type R = Record<string, unknown>;
/** Todas as regras `kind` do caminho, da raiz até o nó. */
function along(path: string[], kind: ".read" | ".write") {
  const out: string[] = [];
  let node: R | undefined = rules;
  if (node?.[kind] !== undefined) out.push(String(node[kind]));
  for (const key of path) {
    node = (node?.[key] ??
      node?.[Object.keys(node ?? {}).find((k) => k.startsWith("$")) ?? ""]) as
      R | undefined;
    if (!node) break;
    if (node[kind] !== undefined) out.push(String(node[kind]));
  }
  return out;
}
const grants = (list: string[]) => list.filter((r) => r !== "false");

describe("regras do Construtor", () => {
  it("a raiz não dá leitura nem escrita", () => {
    expect(rules[".read"]).toBe(false);
    expect(rules[".write"]).toBe(false);
  });

  it("ninguém escreve em builderGames (só as Functions, com o Admin SDK)", () => {
    const walk = (node: R, at: string) => {
      expect(node[".write"], at).toBeUndefined();
      for (const [k, v] of Object.entries(node))
        if (v && typeof v === "object") walk(v as R, `${at}/${k}`);
    };
    walk(rules.builderGames, "builderGames");
    expect(
      grants(along(["builderGames", "ABC234", "public"], ".write")),
    ).toEqual([]);
  });

  it("segredo, resultado e prêmio não são lidos por cliente nenhum", () => {
    for (const leaf of ["secret", "result", "rewards", "meta"])
      expect(
        grants(along(["builderGames", "ABC234", leaf], ".read")),
        leaf,
      ).toEqual([]);
  });

  it("o público só pelos dois jogadores; a mão só pelo dono", () => {
    expect(
      grants(along(["builderGames", "ABC234", "public"], ".read")),
    ).toEqual([
      "auth != null && (data.child('seats/0').val() === auth.uid || data.child('seats/1').val() === auth.uid)",
    ]);
    expect(
      grants(along(["builderGames", "ABC234", "players", "uid1"], ".read")),
    ).toEqual(["auth != null && auth.uid === $uid"]);
  });

  it("lobby do Construtor fechado para clientes", () => {
    expect(grants(along(["builderLobby", "pt", "normal"], ".read"))).toEqual(
      [],
    );
    expect(grants(along(["builderLobby", "pt", "normal"], ".write"))).toEqual(
      [],
    );
  });

  it("salas espelho do Construtor não aceitam escrita do cliente (as clássicas seguem iguais)", () => {
    const w = rules.rooms.$code[".write"] as string;
    expect(w).toContain("data.child('mode').val() !== 'builder'");
    expect(w).toContain("newData.child('mode').val() !== 'builder'");
    expect(w).toContain("data.child('host/uid').val() === auth.uid");
  });

  it("o perfil aceita só o booleano do Construtor em caps", () => {
    expect(rules.profiles.$uid.caps.builder[".validate"]).toBe(
      "newData.isBoolean()",
    );
    expect(rules.profiles.$uid.caps.$other[".validate"]).toBe(false);
  });
});
