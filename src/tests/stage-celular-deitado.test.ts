import { afterEach, describe, expect, it, vi } from "vitest";
import { Capacitor } from "@capacitor/core";
import {
  PHONE_LANDSCAPE_QUERY,
  SIDENAV_QUERY,
  SMALL_LANDSCAPE_QUERY,
  stageQuery,
} from "../hooks/useWideWeb";

// Celular deitado (780×360, 844×390, 915×412) entra no palco 800×450, na web e no app (21/12/2026).
describe("palco no celular deitado", () => {
  afterEach(() => vi.restoreAllMocks());

  it("na web vale a web deitada e o celular deitado", () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(false);
    expect(stageQuery()).toBe(
      `${SIDENAV_QUERY}, ${PHONE_LANDSCAPE_QUERY}, ${SMALL_LANDSCAPE_QUERY}`,
    );
  });

  it("no app vale o mesmo: tablet deitado e celular deitado (22/12/2026)", () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    expect(stageQuery()).toBe(
      `${SIDENAV_QUERY}, ${PHONE_LANDSCAPE_QUERY}, ${SMALL_LANDSCAPE_QUERY}`,
    );
  });

  it("a faixa do celular deitado começa onde a web deitada termina", () => {
    expect(PHONE_LANDSCAPE_QUERY).toContain("max-height: 439px");
    expect(SIDENAV_QUERY).toContain("min-height: 440px");
    expect(PHONE_LANDSCAPE_QUERY).toContain("orientation: landscape");
  });
});
