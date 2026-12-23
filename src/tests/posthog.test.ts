import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Plataforma e chave remota controladas pelo teste.
let native = false;
let flags: Record<string, boolean> = {};
vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => native,
    getPlatform: () => (native ? "android" : "web"),
  },
  registerPlugin: () =>
    new Proxy({}, { get: () => () => Promise.resolve(undefined) }),
}));
vi.mock("../content/content", async (orig) => ({
  ...(await orig<typeof import("../content/content")>()),
  contentFlags: () => flags,
}));

import {
  CONSENT_KEY,
  posthogDecision,
  providerAllowed,
  setAnalyticsConsent,
} from "../services/analytics/privacy";
import {
  posthogConfigProblem,
  readPosthogConfig,
} from "../services/analytics/posthogConfig";
import {
  markPosthogReady,
  posthogCapture,
  posthogError,
  posthogState,
  resetPosthogForTests,
  setPosthogLoaderForTests,
  setPosthogScreen,
  startPosthog,
  type PosthogClient,
} from "../services/analytics/posthog";
import { sanitizeProps, scrubText } from "../services/analytics/allowlist";
import {
  applyIdentity,
  identityStep,
  pseudonymOf,
  type IdentityClient,
} from "../services/analytics/identity";
import { layoutCategory } from "../services/analytics/analyticsContext";
import {
  FLAG_DEFAULTS,
  flag,
  flagExposure,
  resetFlagsForTests,
  setFlagSource,
  settleFlags,
} from "../services/analytics/flags";
import { shouldRecord } from "../services/analytics/replay";
import { surveyAllowed, markSurveyShown } from "../services/analytics/surveys";
import { installErrorReporting, track } from "../services/telemetry";

const TOKEN = "phc_" + "a".repeat(40);
const env = (over: Partial<ImportMetaEnv> = {}) =>
  ({
    VITE_POSTHOG_ENABLED: "1",
    VITE_POSTHOG_PROJECT_TOKEN: TOKEN,
    VITE_POSTHOG_COLLECTION_RULE: "notice",
    ...over,
  }) as ImportMetaEnv;

/** Libera a coleta no ambiente de teste (Android, regra "notice"). */
function allowCollection() {
  native = true;
  vi.stubEnv("VITE_POSTHOG_ENABLED", "1");
  vi.stubEnv("VITE_POSTHOG_PROJECT_TOKEN", TOKEN);
  vi.stubEnv("VITE_POSTHOG_COLLECTION_RULE", "notice");
}

interface Sent {
  name: string;
  props: Record<string, unknown>;
  at?: Date;
}
function fakeClient() {
  const sent: Sent[] = [];
  const errors: { error: Error; props: Record<string, unknown> }[] = [];
  let optedOut = false;
  const client: PosthogClient = {
    capture: (name, props, at) => sent.push({ name, props, at }),
    captureException: (error, props) => errors.push({ error, props }),
    setScreen: () => {},
    optOut: () => (optedOut = true),
  };
  return { client, sent, errors, optedOut: () => optedOut };
}

beforeEach(() => {
  native = false;
  flags = {};
  localStorage.clear();
  resetPosthogForTests();
  setPosthogLoaderForTests(undefined);
  resetFlagsForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("PostHog: configuração e credenciais", () => {
  it("credencial ausente, desligado, chave privada, token e host inválidos não ligam", () => {
    const p = (e: Partial<ImportMetaEnv>) =>
      posthogConfigProblem(readPosthogConfig(env(e)));
    expect(p({})).toBeUndefined();
    expect(p({ VITE_POSTHOG_ENABLED: undefined })).toBe("disabled");
    expect(p({ VITE_POSTHOG_PROJECT_TOKEN: "" })).toBe("missing_token");
    expect(p({ VITE_POSTHOG_PROJECT_TOKEN: "phx_" + "b".repeat(40) })).toBe(
      "private_key_in_frontend",
    );
    expect(p({ VITE_POSTHOG_PROJECT_TOKEN: "abc" })).toBe("invalid_token");
    expect(p({ VITE_POSTHOG_HOST: "http://exemplo.com" })).toBe("invalid_host");
  });
  it("padrão é PostHog Cloud EU, só android e web, recursos opcionais desligados", () => {
    const c = readPosthogConfig({} as ImportMetaEnv);
    expect(c.host).toBe("https://eu.i.posthog.com");
    expect(c.uiHost).toBe("https://eu.posthog.com");
    expect([...c.platforms]).toEqual(["android", "web"]);
    expect(c.rule).toBe("undefined");
    expect(c.enabled || c.replay || c.surveys || c.featureFlags).toBe(false);
    expect(c.errorTracking).toBe(false);
  });
  it("regra de coleta inválida vale como indefinida", () => {
    expect(
      readPosthogConfig(env({ VITE_POSTHOG_COLLECTION_RULE: "sim" })).rule,
    ).toBe("undefined");
  });
});

describe("PostHog: privacidade e consentimento", () => {
  it("fica desligado enquanto a regra de coleta não estiver definida", () => {
    native = true;
    expect(
      posthogDecision(env({ VITE_POSTHOG_COLLECTION_RULE: undefined })),
    ).toEqual({ on: false, reason: "collection_rule_undefined" });
  });
  it("opt_in exige consentimento; notice respeita a recusa", () => {
    native = true;
    const optIn = env({ VITE_POSTHOG_COLLECTION_RULE: "opt_in" });
    expect(posthogDecision(optIn)).toMatchObject({ reason: "no_consent" });
    localStorage.setItem(CONSENT_KEY, "granted");
    expect(posthogDecision(optIn).on).toBe(true);
    localStorage.setItem(CONSENT_KEY, "denied");
    expect(posthogDecision(env())).toMatchObject({ reason: "consent_denied" });
  });
  it("plataforma fora da lista não liga (portais abertos só quando liberados)", () => {
    vi.stubEnv("VITE_PLATFORM", "crazygames");
    expect(posthogDecision(env(), "portal.exemplo.com")).toMatchObject({
      reason: "platform_not_allowed",
    });
    expect(
      posthogDecision(
        env({ VITE_POSTHOG_PLATFORMS: "android,web,crazygames" }),
        "portal.exemplo.com",
      ).on,
    ).toBe(true);
  });
  it("na web só no site publicado; localhost só com build de teste", () => {
    expect(posthogDecision(env(), "localhost")).toMatchObject({
      reason: "host_not_allowed",
    });
    expect(
      posthogDecision(env({ VITE_POSTHOG_ALLOW_LOCAL: "1" }), "localhost").on,
    ).toBe(true);
  });
  it("chave remota de emergência desliga sem publicar app", () => {
    native = true;
    flags = { posthog: false };
    expect(posthogDecision(env())).toMatchObject({
      reason: "remote_kill_switch",
    });
  });
  it.each(["playgama", "gamepix", "y8"])(
    "portal fechado %s: nenhuma medição de fora, nem com tudo configurado",
    (p) => {
      vi.stubEnv("VITE_PLATFORM", p);
      expect(
        posthogDecision(
          env({ VITE_POSTHOG_PLATFORMS: `android,web,${p}` }),
          "x.com",
        ),
      ).toMatchObject({ reason: "sealed_portal" });
      expect(providerAllowed("ga4")).toBe(false);
      expect(providerAllowed("clarity")).toBe(false);
      expect(providerAllowed("gameanalytics")).toBe(false);
      expect(providerAllowed("posthog")).toBe(false);
      expect(providerAllowed("playgamaTelemetry")).toBe(p === "playgama");
    },
  );
  it("GA4 e Clarity mantêm a regra de antes", () => {
    native = true;
    expect(providerAllowed("ga4")).toBe(true);
    expect(providerAllowed("clarity")).toBe(true);
    native = false; // jsdom = localhost
    expect(providerAllowed("ga4")).toBe(false);
    expect(providerAllowed("clarity")).toBe(false);
  });
});

describe("PostHog: início, fila e envio", () => {
  it("inicia uma vez só, mesmo chamado várias vezes (StrictMode)", async () => {
    allowCollection();
    const f = fakeClient();
    const loader = vi.fn(async () => f.client);
    setPosthogLoaderForTests(loader);
    await Promise.all([startPosthog(), startPosthog(), startPosthog()]);
    await startPosthog();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(posthogState().state).toBe("on");
  });
  it("eventos antes do início esperam na fila com a hora real e saem uma vez", async () => {
    allowCollection();
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    posthogCapture("duel_end", { result: "win", mode: "aventura" });
    expect(f.sent).toHaveLength(0);
    await startPosthog();
    expect(f.sent.map((s) => s.name)).toEqual(["duel_end"]);
    expect(f.sent[0]!.at).toBeInstanceOf(Date);
    posthogCapture("duel_end", { result: "loss" });
    expect(f.sent).toHaveLength(2);
  });
  it("só eventos da lista permitida", async () => {
    allowCollection();
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    await startPosthog();
    for (const n of ["coins_flow", "builder_move", "online_turn_sent"])
      posthogCapture(n, {});
    posthogCapture("hint_used", { n: 1 });
    expect(f.sent.map((s) => s.name)).toEqual(["hint_used"]);
  });
  it("marcos de primeira vez não se repetem na sessão", async () => {
    allowCollection();
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    await startPosthog();
    posthogCapture("first_move", {});
    posthogCapture("first_move", {});
    posthogCapture("tutorial_complete", {});
    posthogCapture("tutorial_complete", {});
    expect(f.sent.map((s) => s.name)).toEqual([
      "first_move",
      "tutorial_complete",
    ]);
  });
  it("track() distribui o mesmo evento ao PostHog uma vez, com números como números", async () => {
    allowCollection();
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    await startPosthog();
    track("level_start", { level_number: 3, level_id: "x", attempt: 1 });
    expect(f.sent).toHaveLength(1);
    expect(f.sent[0]!.props).toMatchObject({ level_number: 3, attempt: 1 });
    expect(f.sent[0]!.props.lang).toBeTypeOf("string");
  });
  it("tempo desde a abertura e modo de jogo vão nos marcos do funil", async () => {
    allowCollection();
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    await startPosthog();
    markPosthogReady(performance.now() - 5000);
    setPosthogScreen("partida_aventura");
    posthogCapture("first_word", {});
    expect(f.sent[0]!.props.ms_since_ready).toBeGreaterThanOrEqual(5000);
    expect(f.sent[0]!.props.game_mode).toBe("adventure");
  });
  it("desligado: não baixa o SDK, descarta a fila e ignora eventos", async () => {
    native = true; // sem regra de coleta
    const loader = vi.fn();
    setPosthogLoaderForTests(loader);
    posthogCapture("duel_end", {});
    await startPosthog();
    expect(loader).not.toHaveBeenCalled();
    expect(posthogState()).toMatchObject({
      state: "off",
      reason: "disabled",
      queued: 0,
    });
    expect(() => posthogCapture("duel_end", {})).not.toThrow();
  });
  it("falha de rede ao baixar o SDK não chega ao jogo", async () => {
    allowCollection();
    setPosthogLoaderForTests(() => Promise.reject(new Error("offline")));
    posthogCapture("duel_end", {});
    await expect(startPosthog()).resolves.toBeUndefined();
    expect(posthogState()).toMatchObject({
      state: "off",
      reason: "sdk_load_failed",
      queued: 0,
    });
    expect(() => posthogError(new Error("x"), "caught")).not.toThrow();
  });
  it("SDK indisponível e cliente que lança não quebram o jogo", async () => {
    allowCollection();
    setPosthogLoaderForTests(async () => ({
      capture: () => {
        throw new Error("cota");
      },
      captureException: () => {
        throw new Error("cota");
      },
      setScreen: () => {},
      optOut: () => {},
    }));
    await startPosthog();
    expect(() => posthogCapture("duel_end", {})).not.toThrow();
    resetPosthogForTests();
    setPosthogLoaderForTests(async () => undefined);
    await startPosthog();
    expect(posthogState().reason).toBe("sdk_unavailable");
  });
  it("recusa do consentimento no meio da sessão para tudo", async () => {
    allowCollection();
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    await startPosthog();
    setAnalyticsConsent("denied");
    expect(f.optedOut()).toBe(true);
    posthogCapture("duel_end", {});
    expect(f.sent).toHaveLength(0);
  });
});

describe("PostHog: dados sensíveis", () => {
  it("descarta propriedades fora da lista e limpa textos", () => {
    const out = sanitizeProps({
      mode: "aventura",
      theme: "meu tema digitado",
      opponent: "Fulano",
      email: "a@b.com",
      reason: "falhou para fulano@gmail.com",
      error: "token abcdefghijklmnopqrstuvwxyz0123",
      code: "https://jogar.wordquest.com.br/online/ABC?x=1",
      score: Number.NaN,
      tutorial: true,
    });
    expect(out).toEqual({
      mode: "aventura",
      error: "token [id]",
      code: "https://jogar.wordquest.com.br/online/ABC",
      tutorial: true,
    });
  });
  it("texto de erro sem e-mail, token nem query string", () => {
    expect(
      scrubText(
        "Erro de x@y.com em https://a.com/p?token=1 id 0123456789abcdef0123456789",
        200,
      ),
    ).toBe("Erro de [email] em https://a.com/p id [id]");
  });
  it("erros: o mesmo uma vez por sessão, no máximo 20, e limpos", async () => {
    allowCollection();
    vi.stubEnv("VITE_POSTHOG_ERROR_TRACKING_ENABLED", "1");
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    posthogError(new Error("antes do app_ready de a@b.com"), "window_error");
    await startPosthog();
    expect(f.errors).toHaveLength(1);
    expect(f.errors[0]!.error.message).toBe("antes do app_ready de [email]");
    posthogError(new Error("antes do app_ready de a@b.com"), "window_error");
    expect(f.errors).toHaveLength(1);
    for (let i = 0; i < 40; i++) posthogError(new Error(`e${i}`), "caught");
    expect(f.errors).toHaveLength(20);
  });
});

describe("PostHog: nada retroativo sem regra válida", () => {
  it("opt_in: o que aconteceu antes do aceite nunca é enviado", async () => {
    allowCollection();
    vi.stubEnv("VITE_POSTHOG_COLLECTION_RULE", "opt_in");
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    track("level_start", { attempt: 1 });
    await startPosthog();
    expect(posthogState()).toMatchObject({ state: "off", queued: 0 });
    track("duel_start", {});
    setAnalyticsConsent("granted");
    await vi.waitFor(() => expect(posthogState().state).toBe("on"));
    track("duel_end", { result: "win" });
    expect(f.sent.map((e) => e.name)).toEqual(["duel_end"]);
  });

  it("regra indefinida: a fila da abertura é jogada fora", async () => {
    allowCollection();
    vi.stubEnv("VITE_POSTHOG_COLLECTION_RULE", "");
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    track("level_start", { attempt: 1 });
    await startPosthog();
    expect(posthogState()).toMatchObject({
      state: "off",
      reason: "collection_rule_undefined",
      queued: 0,
    });
    expect(f.sent).toEqual([]);
  });

  it("recusa no meio da sessão: para na hora e não manda a fila", async () => {
    allowCollection();
    const f = fakeClient();
    let release!: () => void;
    setPosthogLoaderForTests(
      () => new Promise((r) => (release = () => r(f.client))),
    );
    const started = startPosthog();
    track("duel_start", {});
    setAnalyticsConsent("denied");
    release();
    await started;
    expect(f.sent).toEqual([]);
    expect(posthogState().state).toBe("off");
  });
});

describe("PostHog: falhas de carregamento", () => {
  it("arquivo do próprio jogo que não carregou vira erro; script de fora não", async () => {
    allowCollection();
    vi.stubEnv("VITE_POSTHOG_ERROR_TRACKING_ENABLED", "1");
    const f = fakeClient();
    setPosthogLoaderForTests(async () => f.client);
    await startPosthog();
    installErrorReporting();
    const falhar = (src: string) => {
      const el = document.createElement("script");
      el.src = src;
      document.body.append(el);
      el.dispatchEvent(new Event("error"));
      el.remove();
    };
    falhar("https://apis.google.com/js/api.js");
    falhar(`${location.origin}/assets/PuzzlePage-abc.js?v=1`);
    expect(f.errors.map((e) => [e.error.name, e.error.message])).toEqual([
      ["ResourceLoadError", `${location.origin}/assets/PuzzlePage-abc.js`],
    ]);
    expect(f.errors[0]!.props.source).toBe("resource");
  });
});

describe("PostHog: identidade", () => {
  it("pseudônimo estável, sem o uid original", async () => {
    const a = await pseudonymOf("uid-original-123");
    expect(a).toMatch(/^p_[0-9a-f]{32}$/);
    expect(a).toBe(await pseudonymOf("uid-original-123"));
    expect(a).not.toContain("uid-original");
    expect(await pseudonymOf("outro")).not.toBe(a);
    expect(await pseudonymOf("")).toBeUndefined();
  });
  it("login, logout e troca de conta", () => {
    expect(identityStep(undefined, undefined)).toBe("none");
    expect(identityStep(undefined, "p_a")).toBe("identify");
    expect(identityStep("p_a", "p_a")).toBe("none");
    expect(identityStep("p_a", undefined)).toBe("reset");
    expect(identityStep("p_a", "p_b")).toBe("reset+identify");
  });
  it("troca de conta zera antes de identificar: nada da anterior passa adiante", () => {
    const log: string[] = [];
    let id = "anon-1";
    const c: IdentityClient = {
      identify: (x) => (log.push(`identify:${x}`), (id = x)),
      reset: () => (log.push("reset"), (id = "anon-2")),
      get_distinct_id: () => id,
    };
    applyIdentity(c, "p_a");
    applyIdentity(c, "p_b");
    applyIdentity(c, undefined);
    expect(log).toEqual(["identify:p_a", "reset", "identify:p_b", "reset"]);
    // Depois de sair, o novo ID anônimo não é o código do aparelho (wq-anon) nem o anterior.
    expect(id).toBe("anon-2");
  });
});

describe("PostHog: SDK sem script externo e filtro antes do envio", () => {
  it("opções: só eventos explícitos, sem gravação, sem script de fora", async () => {
    const { posthogOptions } = await import("../services/analytics/posthogSdk");
    const o = posthogOptions(readPosthogConfig(env()));
    expect(o).toMatchObject({
      api_host: "https://eu.i.posthog.com",
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_external_dependency_loading: true,
      advanced_disable_feature_flags: true,
      capture_exceptions: false,
      persistence: "localStorage",
      person_profiles: "identified_only",
    });
  });
  it("before_send barra eventos automáticos e limpa URL e pilha", async () => {
    const { beforeSend } = await import("../services/analytics/posthogSdk");
    const send = beforeSend(
      readPosthogConfig(env({ VITE_POSTHOG_ERROR_TRACKING_ENABLED: "1" })),
    );
    const ev = (event: string, properties: Record<string, unknown> = {}) =>
      send({ uuid: "u", event, properties });
    expect(ev("$pageview")).toBeNull();
    expect(ev("$autocapture")).toBeNull();
    expect(ev("$feature_flag_called")).toBeNull();
    expect(ev("$set")).toBeNull();
    expect(ev("$identify")).not.toBeNull();
    const kept = ev("duel_end", {
      $current_url: "https://jogar.wordquest.com.br/online/ABC234?x=1",
      $pathname: "/online/ABC234",
    })!;
    expect(kept.properties.$current_url).toBe("https://jogar.wordquest.com.br");
    expect(kept.properties.$pathname).toBeUndefined();
    const ex = ev("$exception", {
      $exception_list: [
        {
          value: "falhou para a@b.com",
          stacktrace: {
            frames: [{ filename: "https://x.com/assets/i.js?v=1" }],
          },
        },
      ],
    })!;
    const item = (
      ex.properties.$exception_list as Record<string, unknown>[]
    )[0]!;
    expect(item.value).toBe("falhou para [email]");
    expect(
      (item.stacktrace as { frames: { filename: string }[] }).frames[0]!
        .filename,
    ).toBe("https://x.com/assets/i.js");
    const noErrors = beforeSend(readPosthogConfig(env()));
    expect(
      noErrors({ uuid: "u", event: "$exception", properties: {} }),
    ).toBeNull();
  });
});

describe("Feature flags tipadas (desligadas)", () => {
  it("sem fonte: padrão local, que é o comportamento atual", async () => {
    await settleFlags(1);
    for (const key of Object.keys(
      FLAG_DEFAULTS,
    ) as (keyof typeof FLAG_DEFAULTS)[])
      expect(flag(key)).toBe(FLAG_DEFAULTS[key]);
  });
  it("valida o tipo, congela na abertura e registra exposição uma vez", async () => {
    let remote: Record<string, unknown> = {
      "new-tutorial": "sim", // tipo errado: ignora
      "automatic-hint": "20s",
      "improved-rematch": true,
    };
    let ready: () => void = () => {};
    const exposures: string[] = [];
    setFlagSource({
      ready: (cb) => (ready = cb),
      value: (k) => remote[k] as boolean | string | undefined,
      exposure: (k) => exposures.push(k),
    });
    ready();
    await settleFlags();
    expect(flag("new-tutorial")).toBe(false);
    expect(flag("automatic-hint")).toBe("20s");
    expect(flag("improved-rematch")).toBe(true);
    remote = { "improved-rematch": false };
    ready(); // painel mudou no meio da sessão: não troca a variante
    expect(flag("improved-rematch")).toBe(true);
    flagExposure("improved-rematch");
    flagExposure("improved-rematch");
    expect(exposures).toEqual(["improved-rematch"]);
  });
  it("sem resposta do servidor dentro do tempo: padrão local", async () => {
    vi.useFakeTimers();
    setFlagSource({
      ready: () => {},
      value: () => undefined,
      exposure: () => {},
    });
    const p = settleFlags(1500);
    vi.advanceTimersByTime(1500);
    await p;
    expect(flag("automatic-hint")).toBe("off");
  });
});

describe("Contexto, gravação e pesquisas", () => {
  it.each([
    [320, 568, "mobile_portrait"],
    [360, 800, "mobile_portrait"],
    [390, 844, "mobile_portrait"],
    [585, 344, "compact_landscape"],
    [640, 360, "compact_landscape"],
    [640, 480, "compact_landscape"],
    [600, 700, "tablet_portrait"],
    [700, 440, "compact_landscape"],
    [760, 570, "tablet_landscape"],
    [768, 1024, "tablet_portrait"],
    [960, 540, "tablet_landscape"],
    [1280, 720, "desktop_landscape"],
    [1920, 1080, "desktop_landscape"],
  ])("%ix%i é %s", (w, h, cat) => {
    expect(layoutCategory(w, h)).toBe(cat);
  });
  it("gravação: nunca desligada nem junto com o Clarity", () => {
    const base = {
      newPlayer: true,
      layout: "mobile_portrait" as const,
      sessionRoll: 0,
    };
    expect(
      shouldRecord({ ...base, enabled: false, clarityRunning: false }),
    ).toBe(false);
    expect(shouldRecord({ ...base, enabled: true, clarityRunning: true })).toBe(
      false,
    );
    expect(
      shouldRecord({ ...base, enabled: true, clarityRunning: false }),
    ).toBe(true);
  });
  it("pesquisa: nunca no tutorial, só em pausa natural e no máximo a cada 14 dias", () => {
    const m = {
      enabled: true,
      inTutorial: false,
      firstMatchDone: true,
      naturalPause: true,
      roll: 0,
      sample: 0.1,
      now: 100 * 86_400_000,
    };
    expect(surveyAllowed(m)).toBe(true);
    expect(surveyAllowed({ ...m, inTutorial: true })).toBe(false);
    expect(surveyAllowed({ ...m, naturalPause: false })).toBe(false);
    expect(surveyAllowed({ ...m, roll: 0.5 })).toBe(false);
    markSurveyShown(m.now - 86_400_000);
    expect(surveyAllowed(m)).toBe(false);
  });
});
