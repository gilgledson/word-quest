import { useEffect } from "react";

/** Quanto a tela precisa encolher (px) para contar como teclado, e não barra do navegador. */
export const KEYBOARD_MIN = 120;
const NOT_TYPING = new Set([
  "button",
  "checkbox",
  "radio",
  "range",
  "submit",
  "reset",
  "file",
  "color",
  "image",
  "hidden",
]);
/** Elemento em que o jogador digita (abre o teclado do celular). */
export function isTyping(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  return el instanceof HTMLInputElement && !NOT_TYPING.has(el.type);
}
/** Teclado aberto: digitando e com a tela bem mais baixa que a maior já vista nessa largura. */
export const keyboardOpen = (
  active: Element | null,
  height: number,
  tallest: number,
) => isTyping(active) && tallest - height >= KEYBOARD_MIN;

/**
 * Marca `<html class="keyboard-open">` enquanto o teclado do celular está aberto. O app não tem o
 * plugin de teclado (nativo: só chegaria com versão nova na loja); no Android o WebView encolhe com
 * o teclado, então a altura da tela basta. Ao abrir, rola o formulário em foco para a vista.
 */
export function useKeyboardOpen() {
  useEffect(() => {
    const root = document.documentElement;
    // Maior altura vista por largura (girar o celular muda as duas).
    const tallest = new Map<number, number>();
    let open = false;
    let lastH = 0;
    let scrollTimer = 0;
    // O botão de enviar (e o campo, logo acima) fica à vista. O teclado sobe em etapas (a tela
    // encolhe várias vezes): rola quando ela para de mudar, não na primeira etapa.
    const reveal = () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        const el = document.activeElement;
        if (!isTyping(el)) return;
        const submit = el
          ?.closest("form")
          ?.querySelector<HTMLElement>("[type=submit]");
        (submit ?? el)?.scrollIntoView?.({ block: "nearest" });
      }, 150);
    };
    const check = () => {
      const h = window.visualViewport?.height ?? window.innerHeight;
      const w = window.innerWidth;
      const max = Math.max(tallest.get(w) ?? 0, h);
      tallest.set(w, max);
      const now = keyboardOpen(document.activeElement, h, max);
      const resized = h !== lastH;
      lastH = h;
      const changed = now !== open;
      if (changed) {
        open = now;
        root.classList.toggle("keyboard-open", now);
      }
      if (now && (resized || changed)) reveal();
    };
    // O foco sai antes de o próximo campo entrar: confere depois de o foco assentar.
    const later = () => window.setTimeout(check, 0);
    check();
    window.addEventListener("resize", check);
    window.visualViewport?.addEventListener("resize", check);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", later);
    return () => {
      window.removeEventListener("resize", check);
      window.visualViewport?.removeEventListener("resize", check);
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", later);
      window.clearTimeout(scrollTimer);
      root.classList.remove("keyboard-open");
    };
  }, []);
}
