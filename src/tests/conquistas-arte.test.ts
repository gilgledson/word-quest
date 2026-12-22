import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../game/achievements";

// A tela de conquistas busca /art/conquistas/<id>.webp; sem o arquivo a medalha aparece quebrada
// (as quatro da Torre ficaram assim até 22/12/2026 e geravam erro de imagem nos portais).
describe("arte das conquistas", () => {
  it("toda conquista tem a sua medalha", () => {
    const missing = ACHIEVEMENTS.map((a) => a.id).filter(
      (id) => !fs.existsSync(`public/art/conquistas/${id}.webp`),
    );
    expect(missing).toEqual([]);
  });
});
