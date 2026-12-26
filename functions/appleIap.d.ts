/** Tipos das regras das compras da App Store (functions/appleIap.js). */
export const APPLE_BUNDLE: string;
export const APPLE_PLUS: Record<string, string>;
export const APPLE_TOKEN_MAX: number;
export interface ApplePurchase {
  transactionId?: string;
  productId?: string;
  bundleId?: string;
  type?: string;
  environment?: string;
  signedDate?: number;
  expiresDate?: number;
  revocationDate?: number;
  quantity?: number;
  storefront?: string;
}
export function readApplePurchase(
  jws: string,
  root?: string,
): ApplePurchase | undefined;
export function applePackCoins(
  p: ApplePurchase | undefined,
  productId: string,
): number | undefined;
export function applePlus(
  p: ApplePurchase | undefined,
  now: number,
): { until: number; plan: string } | undefined;
export function appleTest(p: ApplePurchase): boolean;
export function appleKey(p: ApplePurchase): string;
