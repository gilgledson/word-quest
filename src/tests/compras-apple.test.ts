/** Compras da App Store: o servidor só aceita o que a Apple assinou (functions/appleIap.js). */
import { describe, expect, it } from "vitest";
import {
  APPLE_PLUS,
  APPLE_TOKEN_MAX,
  appleKey,
  applePackCoins,
  applePlus,
  appleTest,
  readApplePurchase,
} from "../../functions/appleIap.js";
import { purchaseKey } from "../../functions/iap.js";
import { PLUS_PLANS } from "../game/premium";
import fixture from "./fixtures/compra-apple.json";

const { raiz, compra, semMarca, antesDoCertificado } = fixture;
const [head, body, sig] = compra.split(".");
const b64 = (o: unknown) =>
  Buffer.from(JSON.stringify(o)).toString("base64url");
const parse = (s: string) =>
  JSON.parse(Buffer.from(s, "base64url").toString()) as Record<string, never>;

describe("assinatura da compra", () => {
  it("lê a compra assinada pela cadeia certa", () => {
    expect(compra.length).toBeLessThan(APPLE_TOKEN_MAX);
    expect(readApplePurchase(compra, raiz)).toMatchObject({
      productId: "moedas_1000",
      transactionId: "2000000001",
    });
  });
  it("recusa outra raiz: no servidor só vale a da Apple", () => {
    expect(readApplePurchase(compra)).toBeUndefined();
  });
  it("recusa conteúdo trocado depois de assinado", () => {
    const more = b64({ ...parse(body), productId: "moedas_2500" });
    expect(readApplePurchase(`${head}.${more}.${sig}`, raiz)).toBeUndefined();
  });
  it("recusa certificado sem a marca de compras da Apple", () => {
    expect(readApplePurchase(semMarca, raiz)).toBeUndefined();
  });
  it("recusa assinatura de antes de o certificado existir", () => {
    expect(readApplePurchase(antesDoCertificado, raiz)).toBeUndefined();
  });
  it("recusa cadeia fora de ordem, outro algoritmo e lixo", () => {
    const h = parse(head) as unknown as { alg: string; x5c: string[] };
    const swapped = b64({ ...h, x5c: [h.x5c[1], h.x5c[0], h.x5c[2]] });
    expect(
      readApplePurchase(`${swapped}.${body}.${sig}`, raiz),
    ).toBeUndefined();
    const none = b64({ ...h, alg: "none" });
    expect(readApplePurchase(`${none}.${body}.`, raiz)).toBeUndefined();
    for (const bad of ["", "a.b", "a.b.c", "....", `${head}.${body}.`])
      expect(readApplePurchase(bad, raiz)).toBeUndefined();
  });
});

describe("o que a compra dá", () => {
  const pack = {
    transactionId: "1",
    bundleId: "br.com.wordquest.game",
    productId: "moedas_400",
    type: "Consumable",
    environment: "Production",
  };
  it("pacote de moedas: só o produto pedido, deste app e não devolvido", () => {
    expect(applePackCoins(pack, "moedas_400")).toBe(400);
    expect(applePackCoins({ ...pack, quantity: 2 }, "moedas_400")).toBe(800);
    // Quem pagou o pacote pequeno não pede o grande.
    expect(applePackCoins(pack, "moedas_2500")).toBeUndefined();
    expect(
      applePackCoins({ ...pack, bundleId: "outro.app" }, "moedas_400"),
    ).toBeUndefined();
    expect(
      applePackCoins({ ...pack, revocationDate: 1 }, "moedas_400"),
    ).toBeUndefined();
    expect(
      applePackCoins({ ...pack, environment: "Xcode" }, "moedas_400"),
    ).toBeUndefined();
    expect(applePackCoins(undefined, "moedas_400")).toBeUndefined();
    expect(
      applePackCoins({ ...pack, productId: "toString" }, "toString"),
    ).toBeUndefined();
  });
  it("Plus: vale até o fim do período, com o plano do produto", () => {
    const sub = {
      ...pack,
      productId: "plus_anual",
      type: "Auto-Renewable Subscription",
      expiresDate: 2000,
    };
    expect(applePlus(sub, 1000)).toEqual({ until: 2000, plan: "anual" });
    expect(applePlus(sub, 2000)).toBeUndefined();
    expect(applePlus({ ...sub, revocationDate: 1 }, 1000)).toBeUndefined();
    expect(applePlus({ ...sub, productId: "outro" }, 1000)).toBeUndefined();
    expect(applePlus(pack, 1000)).toBeUndefined();
    expect(Object.values(APPLE_PLUS).sort()).toEqual([...PLUS_PLANS].sort());
  });
  it("registro separado do da Play e aceito como chave do banco", () => {
    expect(appleKey(pack)).toBe("apple_1");
    expect(purchaseKey(appleKey(pack))).toBe("apple_1");
    expect(appleTest(pack)).toBe(false);
    expect(appleTest({ ...pack, environment: "Sandbox" })).toBe(true);
  });
});
