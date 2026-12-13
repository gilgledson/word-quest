import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isTyping,
  keyboardOpen,
  useKeyboardOpen,
} from "../components/useKeyboardOpen";

const setHeight = (h: number) => {
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    value: h,
  });
  window.dispatchEvent(new Event("resize"));
};
const isOpen = () =>
  document.documentElement.classList.contains("keyboard-open");
afterEach(() => {
  cleanup();
  setHeight(800);
});

describe("teclado aberto esconde a barra de baixo", () => {
  it("só campos de digitar contam", () => {
    const text = document.createElement("input");
    const box = document.createElement("input");
    box.type = "checkbox";
    expect(isTyping(text)).toBe(true);
    expect(isTyping(document.createElement("textarea"))).toBe(true);
    expect(isTyping(box)).toBe(false);
    expect(isTyping(document.createElement("button"))).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
  it("precisa de foco num campo e da tela encolhida", () => {
    const input = document.createElement("input");
    expect(keyboardOpen(input, 500, 800)).toBe(true);
    expect(keyboardOpen(input, 760, 800)).toBe(false);
    expect(keyboardOpen(document.body, 500, 800)).toBe(false);
  });
  it("marca o <html> quando o teclado abre e tira quando fecha", () => {
    setHeight(800);
    const { container } = render(<input aria-label="código" />);
    renderHook(() => useKeyboardOpen());
    const input = container.querySelector("input")!;
    act(() => input.focus());
    expect(isOpen()).toBe(false); // ainda sem teclado
    act(() => setHeight(480));
    expect(isOpen()).toBe(true);
    act(() => setHeight(800));
    expect(isOpen()).toBe(false);
  });
  it("tirar o foco também fecha (teclado recolhido pelo botão voltar)", async () => {
    setHeight(800);
    const { container } = render(<input aria-label="código" />);
    renderHook(() => useKeyboardOpen());
    const input = container.querySelector("input")!;
    act(() => input.focus());
    act(() => setHeight(480));
    expect(isOpen()).toBe(true);
    await act(async () => {
      input.blur();
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(isOpen()).toBe(false);
  });
  it("rola até o botão de enviar depois que o teclado termina de subir (em etapas)", () => {
    vi.useFakeTimers();
    setHeight(800);
    const { container } = render(
      <form>
        <input aria-label="código" />
        <button type="submit">Entrar</button>
      </form>,
    );
    const submit = container.querySelector("button")!;
    const scroll = vi.fn();
    submit.scrollIntoView = scroll;
    renderHook(() => useKeyboardOpen());
    act(() => container.querySelector("input")!.focus());
    // O teclado sobe em três etapas: rola uma vez só, no fim, mirando o botão.
    act(() => setHeight(680));
    act(() => setHeight(560));
    act(() => vi.advanceTimersByTime(50));
    act(() => setHeight(480));
    expect(scroll).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
    // Fechar e abrir de novo (o mesmo campo, ainda em foco) rola outra vez.
    act(() => setHeight(800));
    act(() => setHeight(480));
    act(() => vi.advanceTimersByTime(200));
    expect(scroll).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
