/**
 * Compras da App Store (regras puras, testadas em src/tests/compras-apple.test.ts).
 *
 * O iPhone manda a compra assinada pela Apple (StoreKit 2, um JWS). Aqui se confere a assinatura e a
 * cadeia de certificados até a raiz da Apple, sem chamar a Apple nem guardar chave: quem não tem a
 * chave dela não consegue escrever uma compra. As moedas de cada pacote continuam em iap.js.
 */
import { createHash, verify, X509Certificate } from "node:crypto";
import { PACK_COINS } from "./iap.js";

export const APPLE_BUNDLE = "br.com.wordquest.game";
/** Produtos do Plus na App Store (um por plano) e o plano de cada um no jogo. */
export const APPLE_PLUS = { plus_mensal: "mensal", plus_anual: "anual" };
/** Tamanho máximo da compra assinada (a da Apple leva três certificados e passa de 4 KB). */
export const APPLE_TOKEN_MAX = 16_384;

/** SHA-256 da "Apple Root CA - G3", a raiz que assina as compras. */
const APPLE_ROOT =
  "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179";
/** Marcas que a Apple põe nos certificados das compras: 1.2.840.113635.100.6.11.1 e …6.2.1. */
const LEAF_OID = Buffer.from("060a2a864886f76364060b01", "hex");
const CA_OID = Buffer.from("060a2a864886f76364060201", "hex");

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const json = (part) =>
  JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

/**
 * Confere a assinatura e devolve o conteúdo da compra; se algo não bate, `undefined`.
 * @param {string} jws
 * @param {string} [root] impressão digital da raiz (só os testes trocam)
 */
export function readApplePurchase(jws, root = APPLE_ROOT) {
  try {
    const parts = jws.split(".");
    if (parts.length !== 3) return undefined;
    const header = json(parts[0]);
    if (header.alg !== "ES256" || header.x5c?.length !== 3) return undefined;
    const [leaf, ca, top] = header.x5c.map(
      (c) => new X509Certificate(Buffer.from(c, "base64")),
    );
    if (sha256(top.raw) !== root) return undefined;
    if (!top.ca || !ca.ca || leaf.ca) return undefined;
    if (!ca.checkIssued(top) || !ca.verify(top.publicKey)) return undefined;
    if (!leaf.checkIssued(ca) || !leaf.verify(ca.publicKey)) return undefined;
    if (!leaf.raw.includes(LEAF_OID) || !ca.raw.includes(CA_OID))
      return undefined;
    const signed = verify(
      "sha256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      { key: leaf.publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(parts[2], "base64url"),
    );
    if (!signed) return undefined;
    const body = json(parts[1]);
    // Os certificados precisam valer no dia em que a Apple assinou (compra antiga continua boa).
    const at = body.signedDate;
    if (typeof at !== "number") return undefined;
    for (const c of [leaf, ca, top])
      if (at < Date.parse(c.validFrom) || at > Date.parse(c.validTo))
        return undefined;
    return body;
  } catch {
    return undefined;
  }
}

/** A compra é deste app, da loja de verdade ou de teste (TestFlight e revisão da Apple). */
const ours = (p) =>
  !!p &&
  p.bundleId === APPLE_BUNDLE &&
  (p.environment === "Production" || p.environment === "Sandbox") &&
  typeof p.transactionId === "string" &&
  p.transactionId !== "" &&
  !p.revocationDate;

/**
 * Moedas de um pacote comprado; `undefined` se não vale (outro produto, devolvida, outro app).
 * @param {any} p conteúdo conferido por `readApplePurchase`
 * @param {string} productId
 */
export function applePackCoins(p, productId) {
  if (!ours(p) || p.type !== "Consumable" || p.productId !== productId)
    return undefined;
  if (!Object.hasOwn(PACK_COINS, productId)) return undefined;
  return PACK_COINS[productId] * Math.max(1, Math.floor(p.quantity ?? 1));
}

/**
 * Até quando o Plus vale e o plano; sem direito agora (vencido, devolvido), `undefined`.
 * @param {any} p conteúdo conferido por `readApplePurchase`
 * @param {number} now
 */
export function applePlus(p, now) {
  if (!ours(p) || p.type !== "Auto-Renewable Subscription") return undefined;
  if (!Object.hasOwn(APPLE_PLUS, p.productId)) return undefined;
  if (typeof p.expiresDate !== "number" || p.expiresDate <= now)
    return undefined;
  return { until: p.expiresDate, plan: APPLE_PLUS[p.productId] };
}

/** Compra de teste (sem cobrança de verdade). */
export const appleTest = (p) => p.environment !== "Production";
/** Chave do registro no banco: separada dos pedidos da Play. */
export const appleKey = (p) => `apple_${p.transactionId}`;
