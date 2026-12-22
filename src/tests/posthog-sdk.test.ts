/**
 * O SDK real do PostHog (posthog-js 1.467.6, pacote slim sem dependências externas), com TODA a
 * rede simulada: nada sai da máquina. Confere que ele inicia com as extensões escolhidas, não
 * injeta script de fora, manda só para o host EU e que o filtro barra o que não é do jogo.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readPosthogConfig } from "../services/analytics/posthogConfig";

const requests: { url: string; body: string }[] = [];

beforeAll(() => {
  const fakeFetch = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input instanceof Request ? input.url : input),
        body:
          typeof init?.body === "string"
            ? init.body
            : `<${Object.prototype.toString.call(init?.body)}>`,
      });
      return new Response(JSON.stringify({ status: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );
  vi.stubGlobal("fetch", fakeFetch);
  // XHR e sendBeacon também ficam presos aqui.
  vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(function (
    this: XMLHttpRequest,
    _m: string,
    url: string | URL,
  ) {
    requests.push({ url: String(url), body: "" });
  });
  vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {});
  Object.defineProperty(navigator, "sendBeacon", {
    configurable: true,
    value: (url: string) => (requests.push({ url, body: "" }), true),
  });
});
afterAll(() => vi.unstubAllGlobals());

describe("SDK real do PostHog com rede simulada", () => {
  it("inicia, não baixa script de fora e só fala com o host EU", async () => {
    const scriptsBefore = document.querySelectorAll("script").length;
    const { startPosthogClient } =
      await import("../services/analytics/posthogSdk");
    const config = readPosthogConfig({
      VITE_POSTHOG_ENABLED: "1",
      VITE_POSTHOG_PROJECT_TOKEN: "phc_" + "t".repeat(40),
      VITE_POSTHOG_COLLECTION_RULE: "notice",
      VITE_POSTHOG_ERROR_TRACKING_ENABLED: "1",
    } as ImportMetaEnv);
    const client = await startPosthogClient(config, {
      platform: "web",
      buildVersion: "teste",
      native: false,
      lang: () => "pt",
      appVersion: async () => undefined,
      accountUid: () => undefined,
      onAccountChange: () => {},
      setFlagSource: () => {},
    });
    expect(client).toBeDefined();
    client!.capture("duel_end", { result: "win" });
    // Evento que esperou na fila: sai com a hora em que aconteceu.
    client!.capture("app_ready", { load_ms: 1 }, new Date(Date.now() - 2000));
    client!.captureException(new Error("teste"), { source: "caught" });
    await new Promise((r) => setTimeout(r, 4000));
    expect(document.querySelectorAll("script").length).toBe(scriptsBefore);
    expect(requests.length).toBeGreaterThan(0);
    const urls = requests.map((r) => r.url);
    // Eventos vão para /e/; a configuração do projeto é um JSON (não script); flags desligadas.
    expect(urls.some((u) => /eu\.i\.posthog\.com\/e\//.test(u))).toBe(true);
    expect(urls.some((u) => /\/flags/.test(u))).toBe(false);
    expect(urls.some((u) => /\.js(\?|$)/.test(u))).toBe(false);
    // Os eventos do jogo chegam de fato no lote (e nada de pageview/autocapture).
    const sent = requests
      .filter((r) => r.body.startsWith("{"))
      .flatMap(
        (r) => (JSON.parse(r.body) as { batch: { event: string }[] }).batch,
      )
      .map((e) => e.event);
    expect(sent).toEqual(
      expect.arrayContaining(["duel_end", "app_ready", "$exception"]),
    );
    expect(
      sent.filter((e) => e === "$pageview" || e === "$autocapture"),
    ).toEqual([]);
    for (const r of requests)
      expect(new URL(r.url, "https://x").hostname).toMatch(
        /^eu(-assets)?\.i\.posthog\.com$/,
      );
  }, 10_000);
});
