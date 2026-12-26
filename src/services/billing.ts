/**
 * Pacotes de moedas pagos pela Google Play (Android) ou pela App Store (iPhone); no navegador a loja
 * não mostra nada. Os dois plugins nativos têm os mesmos métodos; abaixo, "Play" vale para as duas.
 *
 * Caminho de uma compra: a Play abre a tela de pagamento (plugin nativo `Billing`), a Function
 * `coinPurchase` confere o pedido com a Google e devolve as moedas do pacote, o jogo soma as moedas
 * e só então consome o produto (para poder ser comprado de novo). Se o app fechar no meio, a compra
 * fica pendente na Play e é entregue na próxima abertura (`resumePurchases`); se nunca for
 * consumida, a Google devolve o dinheiro sozinha em 3 dias.
 */
import { Capacitor } from "@capacitor/core";
import { getFunctions, httpsCallable } from "firebase/functions";
import { create } from "zustand";
import {
  creditPack,
  delivered,
  PACK_IDS,
  packOf,
  type PackId,
} from "../game/coinPacks";
import { usePlayer } from "../stores/player";
import { coinSource } from "./coinFlow";
import { billingPlugin } from "./billingPlugin";
import { firebaseApp } from "./firebaseApp";
import { firebaseUid } from "./firebaseUser";
import { isIos } from "./ios";
import { track } from "./telemetry";

/** Produto à venda, como a Play mostra (preço já formatado na moeda do jogador). */
export interface PackProduct {
  id: string;
  price: string;
}
/** Compra concluída na Play (paga, ainda não consumida). */
export interface Purchase {
  productId: string;
  token: string;
  orderId: string;
}
/**
 * Por que a tela de pagamento voltou sem compra: `user` = o jogador fechou a tela da Play;
 * `pending` = pagamento pendente (boleto, dinheiro), entregue depois por `resumePurchases`.
 */
export type CancelReason = "user" | "pending";
export interface BuyCancelled {
  cancelled: CancelReason;
}
export interface BillingDriver {
  products(ids: string[]): Promise<PackProduct[]>;
  /**
   * Abre a tela de pagamento. Sem compra: `{ cancelled }` com o motivo, ou `undefined` quando o
   * app nativo é antigo e não diz o motivo.
   */
  buy(id: string): Promise<Purchase | BuyCancelled | undefined>;
  /** Compras pagas e ainda não consumidas (o app fechou antes de entregar). */
  pending(): Promise<Purchase[]>;
  consume(token: string): Promise<void>;
  /** Confere a compra no servidor; devolve as moedas do pacote, ou `undefined` se não vale. */
  verify(p: Purchase): Promise<number | undefined>;
}

interface BillingPlugin {
  products(o: { ids: string[] }): Promise<{ products: PackProduct[] }>;
  buy(o: { id: string }): Promise<{
    purchase?: Purchase;
    cancelled?: boolean;
    reason?: CancelReason;
  }>;
  pending(): Promise<{ purchases: Purchase[] }>;
  consume(o: { token: string }): Promise<void>;
  addListener(event: "purchase", fn: () => void): Promise<unknown>;
}
const Billing = billingPlugin as BillingPlugin;

const nativeDriver: BillingDriver = {
  products: async (ids) => (await Billing.products({ ids })).products ?? [],
  buy: async (id) => {
    const r = await Billing.buy({ id });
    if (!r.cancelled) return r.purchase;
    return r.reason ? { cancelled: r.reason } : undefined;
  },
  pending: async () => (await Billing.pending()).purchases ?? [],
  consume: (token) => Billing.consume({ token }),
  verify: async (p) => {
    await firebaseUid();
    const call = httpsCallable<
      { productId: string; token: string; store?: "apple" },
      { coins: number }
    >(getFunctions(firebaseApp(), "us-central1"), "coinPurchase");
    const { data } = await call({
      productId: p.productId,
      token: p.token,
      ...(isIos() && { store: "apple" as const }),
    });
    return data.coins > 0 ? data.coins : undefined;
  },
};

let driver: BillingDriver | undefined;
/** Troca o caminho da Play (testes e o navegador local). `undefined` volta ao normal. */
export function setBillingDriver(d: BillingDriver | undefined) {
  driver = d;
  useBilling.setState({ products: {}, loaded: false });
}
const current = () =>
  driver ?? (Capacitor.isNativePlatform() ? nativeDriver : undefined);

interface BillingState {
  /** Preço de cada pacote à venda (id → preço formatado). Vazio: a loja não mostra os pacotes. */
  products: Record<string, string>;
  loaded: boolean;
}
export const useBilling = create<BillingState>(() => ({
  products: {},
  loaded: false,
}));

/** Busca os preços na Play (uma vez; sem Play ou sem os produtos criados, fica vazio). */
export async function loadPacks(): Promise<void> {
  const d = current();
  if (!d || useBilling.getState().loaded) return;
  try {
    const list = await d.products(PACK_IDS);
    const products: Record<string, string> = {};
    for (const p of list) if (packOf(p.id) && p.price) products[p.id] = p.price;
    useBilling.setState({ products, loaded: true });
  } catch {
    useBilling.setState({ loaded: true });
  }
}

export type PurchaseResult =
  | { ok: true; coins: number }
  | { ok: false; reason: "cancelled" | "failed" | "unverified" };

/** Confere, soma as moedas e consome. Devolve as moedas entregues (0 se o pedido já foi entregue). */
async function deliver(
  d: BillingDriver,
  p: Purchase,
): Promise<number | undefined> {
  const pack = packOf(p.productId);
  if (!pack) return undefined;
  let coins: number | undefined;
  try {
    coins = await d.verify(p);
  } catch {
    coins = undefined;
  }
  if (!coins) return undefined;
  const store = usePlayer.getState();
  const fresh = !delivered(store.player, p.orderId);
  if (fresh) {
    coinSource("compra");
    store.update((pl) => creditPack(pl, pack.id as PackId, p.orderId, coins));
    track("coins_purchased", { product: pack.id, coins });
  }
  // Só depois de as moedas estarem no saldo: consumido, o pacote pode ser comprado de novo.
  await d.consume(p.token).catch(() => {});
  return fresh ? coins : 0;
}

let buying = false;
/** Compra um pacote: tela da Play, conferência no servidor e moedas no saldo. */
export async function buyPack(id: PackId): Promise<PurchaseResult> {
  const d = current();
  if (!d || buying) return { ok: false, reason: "failed" };
  buying = true;
  track("coins_purchase_start", { product: id });
  try {
    let got: Purchase | BuyCancelled | undefined;
    try {
      got = await d.buy(id);
    } catch (e) {
      // A mensagem do plugin traz o código da Play (ex.: "play 6"), para saber o que falhou.
      const code = e instanceof Error ? e.message.slice(0, 40) : "";
      track("coins_purchase_fail", { product: id, reason: "play", code });
      return { ok: false, reason: "failed" };
    }
    if (!got || "cancelled" in got) {
      track("coins_purchase_cancel", {
        product: id,
        reason: got?.cancelled ?? "unknown",
      });
      return { ok: false, reason: "cancelled" };
    }
    const purchase = got;
    const coins = await deliver(d, purchase);
    if (coins === undefined) {
      track("coins_purchase_fail", { product: id, reason: "verify" });
      return { ok: false, reason: "unverified" };
    }
    return { ok: true, coins };
  } finally {
    buying = false;
  }
}

let resumed = false;
/** Entrega compras pagas que ficaram para trás (o app fechou no meio). Uma vez por abertura. */
export async function resumePurchases(): Promise<number> {
  const d = current();
  if (!d || resumed) return 0;
  resumed = true;
  let total = 0;
  try {
    for (const p of await d.pending()) {
      const coins = await deliver(d, p);
      if (coins) {
        total += coins;
        track("coins_purchase_resumed", { product: p.productId, coins });
      }
    }
  } catch {
    resumed = false;
  }
  return total;
}
let listening = false;
/**
 * No iPhone, a compra pode chegar sozinha: aprovada depois pelo responsável ou pelo banco, ou feita
 * em outro aparelho. `then` roda junto (o Plus confere as compras dele).
 */
export function listenPurchases(then: () => void) {
  if (listening || !isIos()) return;
  listening = true;
  void Billing.addListener("purchase", () => {
    resumed = false;
    void resumePurchases();
    then();
  });
}
/** Para os testes: esquece que já entregou as pendentes nesta abertura. */
export function resetBillingForTests() {
  resumed = false;
  buying = false;
  listening = false;
}
