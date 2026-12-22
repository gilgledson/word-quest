/**
 * `.at()` para navegadores antigos (Chrome até 91, Safari até 15.3), comuns nos portais: sem ele a
 * partida quebrava ao mostrar o nome do rival (Playgama, 22/12/2026). Precisa ser o primeiro import
 * do `main.tsx`; onde o navegador já tem o método, nada muda.
 */
function at<T>(this: ArrayLike<T>, index?: number): T | undefined {
  const n = Math.trunc(Number(index)) || 0;
  return this[n < 0 ? this.length + n : n];
}

export function installAt() {
  for (const proto of [Array.prototype, String.prototype] as object[])
    if (!("at" in proto))
      Object.defineProperty(proto, "at", {
        value: at,
        writable: true,
        configurable: true,
      });
}

installAt();
