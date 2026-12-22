import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as off from "../services/firebaseOff";

/** Todos os arquivos .ts/.tsx do jogo (sem os testes). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === "tests" ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("Firebase de mentira dos portais fechados (Playgama)", () => {
  it("tem cada nome que o jogo importa de firebase/* (senão o build da Playgama quebra)", () => {
    const missing = new Set<string>();
    for (const file of sources("src")) {
      const code = readFileSync(file, "utf8");
      for (const m of code.matchAll(
        /import\s+(?!type\b)\{([^}]*)\}\s+from\s+"firebase\/[^"]+"/g,
      )) {
        for (const raw of m[1]!.split(",")) {
          const name = raw
            .trim()
            .replace(/^type\s+.*/, "")
            .split(/\s+as\s+/)[0]!;
          if (name && !(name in off)) missing.add(`${name} (${file})`);
        }
      }
    }
    expect([...missing]).toEqual([]);
  });
});
