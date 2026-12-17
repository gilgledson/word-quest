import { describe, expect, it } from "vitest";
import { reportError, screenOf, track } from "../services/telemetry";

describe("medição de uso", () => {
  it("dá nome às telas sem levar código de sala nem número da grade", () => {
    expect(screenOf("/")).toBe("home");
    expect(screenOf("/map/vila")).toBe("mapa");
    expect(screenOf("/casual")).toBe("casual");
    expect(screenOf("/daily")).toBe("diario");
    expect(screenOf("/profile")).toBe("perfil");
    expect(screenOf("/online")).toBe("online_lobby");
    expect(screenOf("/online/ABC234")).toBe("partida_online");
    // A configuração do duelo não é partida, e a loja tem nome próprio.
    expect(screenOf("/online/nova")).toBe("online_configurar");
    expect(screenOf("/loja")).toBe("loja");
    expect(screenOf("/play/daily")).toBe("partida_diario");
    expect(screenOf("/play/casual-animais-3")).toBe("partida_casual");
    expect(screenOf("/play/vila-1")).toBe("partida_aventura");
    expect(screenOf("/qualquer")).toBe("outra");
  });
  it("separa as telas do Construtor de Palavras", () => {
    expect(screenOf("/construtor")).toBe("construtor");
    expect(screenOf("/construtor/online/buscar")).toBe("construtor_busca");
    expect(screenOf("/construtor/online/H94ZBM")).toBe(
      "partida_construtor_online",
    );
    expect(screenOf("/construtor/tutorial")).toBe("construtor_tutorial");
    expect(screenOf(`/construtor/${encodeURIComponent("adv:vila-3")}`)).toBe(
      "partida_construtor_aventura",
    );
    expect(screenOf(`/construtor/${encodeURIComponent("bot:H94ZBM")}`)).toBe(
      "partida_construtor_bot",
    );
    expect(screenOf("/construtor/local-1")).toBe("partida_construtor");
    expect(screenOf("/construtor/%E0%A4%A")).toBe("partida_construtor");
  });
  it("no navegador não chama nada e não lança", () => {
    expect(() => track("duel_end", { result: "win" })).not.toThrow();
    expect(() => reportError(new Error("x"))).not.toThrow();
    expect(() => reportError("texto solto")).not.toThrow();
  });
});
