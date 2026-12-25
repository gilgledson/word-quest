import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playgamaEvents } from "../services/playgamaEvents";
import { installErrorReporting, track } from "../services/telemetry";
import {
  posthogState,
  resetPosthogForTests,
  startPosthog,
} from "../services/analytics/posthog";
import {
  enterMatch,
  noteScreen,
  resetExitTracking,
  startExitTracking,
} from "../services/exitTracking";

const send = vi.fn();
const sent = () => send.mock.calls.map(([name]) => name);
const setVisibility = (state: string) =>
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });

beforeEach(() => {
  send.mockReset();
  vi.stubEnv("VITE_PLATFORM", "playgama");
  (globalThis as unknown as { bridge: unknown }).bridge = {
    analytics: { send },
  };
});
afterEach(() => {
  resetExitTracking();
  setVisibility("visible");
  vi.unstubAllEnvs();
  delete (globalThis as unknown as { bridge?: unknown }).bridge;
});

describe("eventos na telemetria da Playgama", () => {
  it("1ª fase do novato: tutorial e fase começam", () => {
    track("level_start", {
      level_number: 1,
      attempt: 1,
      bot_level: "facil",
      tutorial: true,
    });
    // O duel_start da mesma partida não repete o início.
    track("duel_start", { mode: "aventura", bot_level: "facil" });
    expect(send.mock.calls).toEqual([
      ["tutorial_step", { step_id: "started", step_index: 0 }],
      [
        "level_started",
        {
          mode: "aventura",
          step_id: "aventura_1",
          step_index: 1,
          attempt: 1,
          bot_level: "facil",
          tutorial: true,
        },
      ],
    ]);
  });

  it("vitória, derrota e empate", () => {
    const end = { mode: "aventura", level_number: 3, duration_s: 90 };
    track("duel_end", { ...end, result: "win" });
    track("duel_end", { ...end, result: "loss" });
    track("duel_end", { ...end, result: "draw" });
    expect(sent()).toEqual(["level_completed", "level_failed", "level_failed"]);
    expect(send.mock.calls[0][1]).toMatchObject({
      step_index: 3,
      duration_sec: 90,
    });
    expect(send.mock.calls[1][1].reason).toBe("loss");
    expect(send.mock.calls[2][1].reason).toBe("draw");
  });

  it("todo modo tem um início e um fim com o mesmo step_id", () => {
    const pairs: [string, object, string, object, string][] = [
      [
        "duel_start",
        { mode: "diario" },
        "duel_end",
        { mode: "diario" },
        "diario",
      ],
      ["tower_start", { floor: 4 }, "tower_end", { floor: 4 }, "torre_4"],
      [
        "builder_start",
        { kind: "bot" },
        "builder_end",
        { game_kind: "bot", outcome: "win" },
        "construtor_bot",
      ],
    ];
    for (const [start, a, end, b, id] of pairs) {
      const [s] = playgamaEvents(start, { ...a });
      const [e] = playgamaEvents(end, { result: "win", ...b });
      expect([s[0], s[1].step_id]).toEqual(["level_started", id]);
      expect([e[0], e[1].step_id]).toEqual(["level_completed", id]);
    }
    // Torre: o duel_* da mesma partida não conta em dobro.
    expect(playgamaEvents("duel_start", { mode: "torre" })).toEqual([]);
    expect(playgamaEvents("duel_end", { mode: "torre" })).toEqual([]);
  });

  it("saída do balão da pista vira clue_ok, com o caminho", () => {
    expect(playgamaEvents("tutorial_clue_ok", { via: "letter" })).toEqual([
      ["tutorial_step", { step_id: "clue_ok", step_index: 0, via: "letter" }],
    ]);
  });

  it("passos do tutorial, com o que foi pulado", () => {
    track("tutorial_letter", { word_length: 4 });
    track("tutorial_word_done", { word_length: 4 });
    track("tutorial_skipped", { step: "rival", letters_placed: 4 });
    track("tutorial_complete");
    expect(sent()).toEqual([
      "tutorial_step",
      "tutorial_step",
      "tutorial_skipped",
      "tutorial_completed",
    ]);
  });

  it("saída no meio da partida entra na fila antes de o SDK mandá-la", () => {
    const order: string[] = [];
    send.mockImplementation((name: string) => order.push(name));
    // O Bridge registra o listener dele primeiro (initialize roda antes do jogo).
    const flush = () => order.push("flush");
    document.addEventListener("visibilitychange", flush);
    startExitTracking();
    noteScreen("partida_aventura");
    enterMatch("s", () => ({ mode: "aventura", level_number: 1, round: 2 }));
    setVisibility("hidden");
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    document.removeEventListener("visibilitychange", flush);
    expect(order).toEqual(["player_left", "flush"]);
    expect(send.mock.calls[0][1]).toMatchObject({
      screen: "partida_aventura",
      in_match: true,
      step_id: "aventura_1",
      round: 2,
    });
  });

  it("evento fora do funil nem toca no Bridge (antes de iniciar, isso vira erro no painel deles)", () => {
    const read = vi.fn();
    (globalThis as unknown as { bridge: unknown }).bridge = {
      get analytics() {
        read();
        return { send };
      },
    };
    track("screen_view", { screen: "home" });
    expect(read).not.toHaveBeenCalled();
  });

  it("fora da Playgama, ou sem o SDK, não manda nada nem quebra", () => {
    delete (globalThis as unknown as { bridge?: unknown }).bridge;
    expect(() => track("tutorial_complete")).not.toThrow();
    (globalThis as unknown as { bridge: unknown }).bridge = {
      analytics: { send },
    };
    vi.stubEnv("VITE_PLATFORM", "");
    track("tutorial_complete");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("Playgama com o PostHog configurado no build", () => {
  afterEach(() => resetPosthogForTests());

  it("o Bridge recebe o funil igual; o PostHog fica desligado e sem fila", async () => {
    vi.stubEnv("VITE_POSTHOG_ENABLED", "1");
    vi.stubEnv("VITE_POSTHOG_PROJECT_TOKEN", "phc_" + "t".repeat(40));
    vi.stubEnv("VITE_POSTHOG_COLLECTION_RULE", "notice");
    vi.stubEnv("VITE_POSTHOG_PLATFORMS", "android,web,playgama");
    await startPosthog();
    track("level_start", { level_number: 1, attempt: 1, tutorial: true });
    expect(sent()).toEqual(["tutorial_step", "level_started"]);
    expect(posthogState()).toMatchObject({
      state: "off",
      reason: "sealed_portal",
      queued: 0,
    });
  });

  it("não instala os ouvintes de erro da web", () => {
    const add = vi.spyOn(window, "addEventListener");
    installErrorReporting();
    expect(add.mock.calls.map(([type]) => type)).not.toContain("error");
    expect(add.mock.calls.map(([type]) => type)).not.toContain(
      "unhandledrejection",
    );
    add.mockRestore();
  });
});

describe("aberturas seguidas da página (ciclo de recarga)", () => {
  const mem = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    } as unknown as Storage;
  };

  it("conta as aberturas do último minuto e o intervalo desde a anterior", async () => {
    const { noteLoad, resetLoadBurst } = await import("../services/loadBurst");
    const store = mem();
    resetLoadBurst();
    expect(noteLoad(100_000, store)).toMatchObject({ quick: 1, gap_s: -1 });
    resetLoadBurst();
    expect(noteLoad(103_000, store)).toMatchObject({ quick: 2, gap_s: 3 });
    resetLoadBurst();
    expect(noteLoad(115_000, store)).toMatchObject({ quick: 3, gap_s: 12 });
    // Mais de um minuto depois: abertura normal de novo.
    resetLoadBurst();
    expect(noteLoad(200_000, store)).toMatchObject({ quick: 1, gap_s: -1 });
    resetLoadBurst();
  });

  it("uma vez por página: chamar de novo não conta outra abertura", async () => {
    const { noteLoad, resetLoadBurst } = await import("../services/loadBurst");
    const store = mem();
    resetLoadBurst();
    const first = noteLoad(1_000, store);
    expect(noteLoad(2_000, store)).toBe(first);
    expect(first.quick).toBe(1);
    resetLoadBurst();
  });

  it("sem armazenamento, conta só esta abertura e não quebra", async () => {
    const { noteLoad, resetLoadBurst } = await import("../services/loadBurst");
    const broken = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    } as unknown as Storage;
    resetLoadBurst();
    expect(noteLoad(1_000, broken)).toMatchObject({ quick: 1, gap_s: -1 });
    resetLoadBurst();
  });

  it("app_ready vira page_opened na Playgama, com o tipo de abertura", () => {
    expect(
      playgamaEvents("app_ready", {
        load_ms: 900,
        bundle: "x",
        nav: "reload",
        quick: 3,
        gap_s: 4,
        framed: true,
        vw: 585,
        vh: 344,
        game_lang: "en",
        platform_lang: "ru",
      }),
    ).toEqual([
      [
        "page_opened",
        {
          nav: "reload",
          quick_loads: 3,
          gap_sec: 4,
          framed: true,
          frame_w: 585,
          frame_h: 344,
          game_lang: "en",
          platform_lang: "ru",
        },
      ],
    ]);
  });
});
