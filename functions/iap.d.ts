/** Tipos das regras dos pacotes de moedas (functions/iap.js). */
export const PACK_COINS: Record<string, number>;
export function purchaseValid(
  p: { purchaseState?: number; consumptionState?: number } | null | undefined,
): boolean;
export function purchaseKey(id: string): string;
export const NO_ADS_ID: string;
export const PLUS_ID: string;
export function noAdsValid(
  p: { purchaseState?: number; consumptionState?: number } | null | undefined,
): boolean;
export function plusEntitlement(
  sub: unknown,
  now: number,
): { until: number; plan?: string; test: boolean } | undefined;
