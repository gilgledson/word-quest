/** Tipos das regras dos pacotes de moedas (functions/iap.js). */
export const PACK_COINS: Record<string, number>;
export function purchaseValid(
  p: { purchaseState?: number; consumptionState?: number } | null | undefined,
): boolean;
export function purchaseKey(id: string): string;
