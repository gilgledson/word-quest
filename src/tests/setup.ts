import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";
// jsdom não tem canvas: o confete é trocado por um dublê em todos os testes.
vi.mock("canvas-confetti", () => ({ default: () => Promise.resolve() }));
// jsdom does not implement PointerEvent or hit testing.
if (!window.PointerEvent) {
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    pointerType: string;
    isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  Object.defineProperty(window, "PointerEvent", {
    value: TestPointerEvent,
    configurable: true,
  });
}
if (!document.elementFromPoint)
  Object.defineProperty(document, "elementFromPoint", {
    value: () => null,
    writable: true,
    configurable: true,
  });
// jsdom não toca áudio: evita o aviso "not implemented" de play()/pause().
Object.defineProperty(HTMLMediaElement.prototype, "play", {
  value: () => Promise.resolve(),
  configurable: true,
  writable: true,
});
Object.defineProperty(HTMLMediaElement.prototype, "pause", {
  value: () => {},
  configurable: true,
  writable: true,
});
// O tour (react-joyride) precisa de layout real: nos testes de unidade ele é trocado por um dublê que
// só guarda as últimas props (ver `gametour.test.tsx`); o e2e cobre o tour de verdade.
vi.mock("react-joyride", () => ({
  Joyride: (props: unknown) => {
    (globalThis as { __joyride?: unknown[] }).__joyride = [
      ...((globalThis as { __joyride?: unknown[] }).__joyride ?? []),
      props,
    ];
    return null;
  },
}));
// Os testes rodam em português (o jsdom diz "en-US"); os de inglês trocam com `setLang("en")`.
import { setLang } from "../i18n";
setLang("pt");

// A barra de baixo (Uxelith Bottom Tab Bar) lê "reduzir movimento" e mede as abas: o jsdom não tem
// matchMedia nem ResizeObserver, então os dois ganham versões vazias aqui.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Início direto na fase 1 (FirstHome): desligado nos testes para a tela inicial aparecer como antes;
// src/tests/home.test.tsx liga de propósito para testar o início direto.
import { beforeEach as setupBeforeEach } from "vitest";
setupBeforeEach(() => {
  try {
    localStorage.setItem("wordquest.autostart", "0");
  } catch {
    /* ambiente sem localStorage */
  }
});
