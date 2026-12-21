import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MEDIATION_LOAD_WAIT_MS,
  mediationBreakDriver,
  mediationRewardedDriver,
  setMediationPlugin,
  startMediationEarly,
  type ConsentEvent,
  type MediationPlugin,
} from "../services/mediation";
import * as telemetry from "../services/telemetry";
import { AdUnavailable } from "../services/rewardedAds";
import { Capacitor } from "@capacitor/core";

type Listener = (e: { type: "rewarded" | "interstitial" }) => void;
type ConsentListener = (e: ConsentEvent) => void;

/** Plugin falso: guarda o que está pronto e deixa o teste avisar quando um vídeo carrega. */
function fakePlugin() {
  const ready = { rewarded: false, interstitial: false };
  const listeners: Listener[] = [];
  const consent: ConsentListener[] = [];
  let inits = 0;
  const p: MediationPlugin & {
    ready: typeof ready;
    fire(type: "rewarded" | "interstitial"): void;
    inits(): number;
    listeners: Listener[];
    consent: ConsentListener[];
  } = {
    ready,
    listeners,
    consent,
    inits: () => inits,
    fire(type) {
      ready[type] = true;
      listeners.forEach((l) => l({ type }));
    },
    initialize: vi.fn(async () => {
      inits++;
      return { errors: [] };
    }),
    isLoaded: vi.fn(
      async ({ type }: { type: "rewarded" | "interstitial" }) => ({
        loaded: ready[type],
      }),
    ),
    showRewarded: vi.fn(async () => ({ shown: true, earned: true })),
    showInterstitial: vi.fn(async () => ({ shown: true, earned: false })),
    addListener: vi.fn(async (event: string, fn: never) => {
      if (event === "consent") {
        consent.push(fn as ConsentListener);
        return { remove: async () => {} };
      }
      listeners.push(fn);
      return {
        remove: async () => {
          listeners.splice(listeners.indexOf(fn), 1);
        },
      };
    }),
  };
  return p;
}

describe("vídeos pela mediação (Appodeal)", () => {
  let plugin: ReturnType<typeof fakePlugin>;
  beforeEach(() => {
    plugin = fakePlugin();
    setMediationPlugin(plugin);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("liga cedo (fim da 1ª partida) só no app com a mediação, e o vídeo reaproveita", async () => {
    startMediationEarly();
    await Promise.resolve();
    expect(plugin.inits()).toBe(0); // navegador/app antigo: nada
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(true);
    startMediationEarly();
    startMediationEarly();
    await mediationRewardedDriver().setup();
    expect(plugin.inits()).toBe(1);
    vi.restoreAllMocks();
  });

  it("falha ao ligar cedo não quebra e deixa o vídeo tentar de novo", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(true);
    plugin.initialize = vi.fn(async () => {
      throw new Error("sem rede");
    });
    startMediationEarly();
    await new Promise((r) => setTimeout(r, 0));
    plugin.initialize = vi.fn(async () => ({ errors: [] }));
    await expect(mediationRewardedDriver().setup()).resolves.toBe(true);
    vi.restoreAllMocks();
  });

  it("mede o início do SDK uma vez, com quem pediu (abertura do app)", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(true);
    const track = vi.spyOn(telemetry, "track").mockImplementation(() => {});
    plugin.initialize = vi.fn(async () => ({ errors: ["unity"] }));
    startMediationEarly("app_open");
    await new Promise((r) => setTimeout(r, 0));
    startMediationEarly("first_match");
    await mediationRewardedDriver().setup();
    const started = track.mock.calls.filter(
      (c) => c[0] === "mediation_started",
    );
    expect(started).toHaveLength(1);
    expect(started[0][1]).toMatchObject({ from: "app_open", errors: "1" });
    expect(typeof (started[0][1] as { secs: unknown }).secs).toBe("string");
    vi.restoreAllMocks();
  });

  it("falha ao ligar na abertura vira evento de erro e o fim da partida tenta de novo", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(true);
    const track = vi.spyOn(telemetry, "track").mockImplementation(() => {});
    plugin.initialize = vi.fn(async () => {
      throw new Error("sem rede");
    });
    startMediationEarly("app_open");
    await new Promise((r) => setTimeout(r, 0));
    expect(track).toHaveBeenCalledWith("mediation_start_error", {
      from: "app_open",
      reason: "sem rede",
    });
    plugin.initialize = vi.fn(async () => ({ errors: [] }));
    startMediationEarly("first_match");
    await new Promise((r) => setTimeout(r, 0));
    expect(track).toHaveBeenCalledWith(
      "mediation_started",
      expect.objectContaining({ from: "first_match", errors: "0" }),
    );
    vi.restoreAllMocks();
  });

  it("inicia o SDK uma vez só", async () => {
    const d = mediationRewardedDriver();
    await d.setup();
    await d.setup();
    plugin.ready.rewarded = true;
    plugin.ready.interstitial = true;
    await d.load();
    await mediationBreakDriver().load();
    expect(plugin.inits()).toBe(1);
  });

  it("carga espera o aviso de vídeo pronto e larga o ouvinte", async () => {
    const d = mediationRewardedDriver();
    const loading = d.load();
    await vi.waitFor(() => expect(plugin.listeners.length).toBe(1));
    plugin.fire("interstitial"); // outro tipo: continua esperando
    expect(plugin.listeners.length).toBe(1);
    plugin.fire("rewarded");
    await expect(loading).resolves.toBe(true);
    await vi.waitFor(() => expect(plugin.listeners.length).toBe(0));
  });

  it("sem vídeo a tempo, a carga falha com motivo (o SDK segue tentando)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const d = mediationRewardedDriver();
    const loading = d.load().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(MEDIATION_LOAD_WAIT_MS);
    const err = await loading;
    expect(err).toBeInstanceOf(AdUnavailable);
    expect(err).toMatchObject({ stage: "load", code: "mediation" });
  });

  it("avisa o vídeo premiado que fica pronto fora de uma carga", async () => {
    const d = mediationRewardedDriver();
    const fn = vi.fn();
    d.onLoaded!(fn);
    await vi.waitFor(() => expect(plugin.listeners.length).toBe(1));
    plugin.fire("interstitial");
    expect(fn).not.toHaveBeenCalled();
    plugin.fire("rewarded");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("premiado: assistido até o fim paga; fechado antes, não", async () => {
    const d = mediationRewardedDriver();
    expect(await d.show()).toEqual({ earned: true });
    plugin.showRewarded = vi.fn(async () => ({
      shown: true,
      earned: false,
      reason: "closed_early",
    }));
    expect(await d.show()).toEqual({ earned: false, reason: "closed_early" });
  });

  it("tela cheia: diz se o vídeo apareceu", async () => {
    const d = mediationBreakDriver();
    plugin.ready.interstitial = true;
    expect(await d.load()).toBe(true);
    expect(await d.show()).toEqual({ shown: true });
    plugin.showInterstitial = vi.fn(async () => ({
      shown: false,
      earned: false,
      reason: "not_ready",
    }));
    expect(await d.show()).toEqual({ shown: false, reason: "not_ready" });
  });

  it("falha ao iniciar vira 'init' e deixa tentar de novo", async () => {
    plugin.initialize = vi.fn(async () => {
      throw new Error("no_activity");
    });
    const d = mediationRewardedDriver();
    await expect(d.setup()).rejects.toMatchObject({ stage: "init" });
    plugin.initialize = vi.fn(async () => ({ errors: [] }));
    await expect(d.setup()).resolves.toBe(true);
  });

  it("mede o formulário de consentimento do Appodeal, sem repetir o ouvinte", async () => {
    const track = vi.spyOn(telemetry, "track").mockImplementation(() => {});
    const d = mediationRewardedDriver();
    plugin.initialize = vi.fn(async () => {
      throw new Error("falhou");
    });
    await expect(d.setup()).rejects.toBeInstanceOf(AdUnavailable);
    plugin.initialize = vi.fn(async () => ({ errors: [] }));
    await d.setup();
    expect(plugin.consent.length).toBe(1);
    const fire = plugin.consent[0];
    fire({ stage: "not_required", status: "NotRequired" });
    fire({ stage: "required", status: "Required" });
    fire({ stage: "shown", status: "Required" });
    fire({ stage: "closed", status: "Obtained" });
    fire({ stage: "error", detail: "sem rede" });
    expect(
      track.mock.calls.filter((c) => c[0].startsWith("ad_consent")),
    ).toEqual([
      ["ad_consent_required"],
      ["ad_consent_shown"],
      ["ad_consent_closed"],
      ["ad_consent_error", { reason: "sem rede" }],
    ]);
    track.mockRestore();
  });
});
