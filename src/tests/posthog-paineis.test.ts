/** Os painéis (docs/posthog/paineis.json) só usam eventos e propriedades que o jogo manda. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ALLOWED_PROPS, POSTHOG_EVENTS } from "../services/analytics/allowlist";

const file = resolve(process.cwd(), "docs/posthog/paineis.json");
const { paineis } = JSON.parse(readFileSync(file, "utf8")) as {
  paineis: { nome: string; consultas: { nome: string; query: unknown }[] }[];
};
const json = JSON.stringify(paineis);
const SDK_EVENTS = new Set(["$exception"]);

describe("painéis do PostHog", () => {
  it("são os 6 pedidos, com consultas dos tipos documentados", () => {
    expect(paineis).toHaveLength(6);
    for (const p of paineis)
      for (const c of p.consultas)
        expect(["FunnelsQuery", "RetentionQuery", "HogQLQuery"]).toContain(
          (c.query as { kind: string }).kind,
        );
  });

  it("todo evento citado está na lista permitida", () => {
    const events = new Set([
      ...[...json.matchAll(/"event":"([^"]+)"/g)].map((m) => m[1]!),
      ...[...json.matchAll(/"id":"([a-z_$]+)","type":"events"/g)].map(
        (m) => m[1]!,
      ),
      ...[...json.matchAll(/'([a-z$][a-z0-9_]+)'/g)].map((m) => m[1]!),
    ]);
    expect(events.size).toBeGreaterThan(10);
    for (const e of events)
      expect(POSTHOG_EVENTS.has(e) || SDK_EVENTS.has(e), e).toBe(true);
  });

  it("toda propriedade do jogo citada é enviada", () => {
    const props = new Set([
      ...[...json.matchAll(/properties\.([a-z_]+)/g)].map((m) => m[1]!),
      ...[...json.matchAll(/"breakdown":"([a-z_]+)"/g)].map((m) => m[1]!),
      ...[...json.matchAll(/"key":"([a-z_]+)"/g)].map((m) => m[1]!),
    ]);
    for (const p of props) expect(ALLOWED_PROPS.has(p), p).toBe(true);
  });
});
