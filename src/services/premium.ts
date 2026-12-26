/**
 * "Sem anúncios" e a assinatura WordQuest Plus pela Google Play (só no app Android com o código
 * nativo novo, 6.8 em diante: os apps antigos não têm `capabilities` e nada disso aparece). No
 * iPhone, a assinatura é da App Store e não há "Sem anúncios" (lá o jogo não mostra anúncios).
 *
 * Caminho de uma compra: a Play abre a tela de pagamento (plugin nativo `Billing`), a Function
 * `premiumPurchase` confere o pedido com a Google e devolve o direito, o jogo guarda o direito no
 * jogador (game/premium) e só então confirma a compra na Play (`acknowledge`; sem isso a Google
 * devolve o dinheiro em 3 dias). A cada abertura do app, as compras da conta Google voltam
 * (`restorePremium`): renovação, cancelamento e troca de aparelho se acertam sozinhos.
 */
import { Capacitor } from "@capacitor/core";
import { getFunctions, httpsCallable } from "firebase/functions";
import { create } from "zustand";
import {
  endPlus,
  grantNoAds,
  grantPlus,
  NO_ADS_ID,
  PLUS_ID,
  type PlusPlan,
} from "../game/premium";
import { usePlayer } from "../stores/player";
import { coinSource } from "./coinFlow";
import { billingPlugin } from "./billingPlugin";
import { firebaseApp } from "./firebaseApp";
import { firebaseUid } from "./firebaseUser";
import { isIos } from "./ios";
import { track } from "./telemetry";

/** Plano da assinatura como a Play mostra (preço na moeda do jogador). */
export interface PlanOffer {
  plan: string;
  offerToken: string;
  price: string;
  /** Preço em milionésimos (para a economia do anual). */
  micros?: number;
  /** Período ISO da cobrança ("P1M", "P1Y"). */
  period?: string;
  /** Este jogador tem direito ao teste grátis. */
  trial?: boolean;
  trialPeriod?: string;
}
/** Compra da conta Google (paga), como a Play devolve. */
export interface OwnedPurchase {
  productId: string;
  token: string;
  orderId: string;
  acknowledged?: boolean;
  autoRenewing?: boolean;
}
/** O que a Function devolve: o direito conferido, ou `expired` (a Play diz que não vale mais). */
export type Verified =
  { noAds: true } | { plusUntil: number; plan?: string } | "expired";

export interface PremiumDriver {
  /** Este app sabe vender assinatura (código nativo novo). */
  supported(): Promise<boolean>;
  products(): Promise<{ noAds?: string; plans: PlanOffer[] }>;
  /** Tela de pagamento; sem compra, `undefined` (o jogador fechou, ou pagamento pendente). */
  buy(
    productId: string,
    offerToken?: string,
  ): Promise<OwnedPurchase | undefined>;
  /** Compras da conta Google ainda valendo ("Sem anúncios", assinatura ativa). */
  owned(): Promise<OwnedPurchase[]>;
  acknowledge(token: string): Promise<void>;
  verify(productId: string, token: string): Promise<Verified | undefined>;
  manage(): Promise<void>;
  /** iPhone: busca de novo as compras na conta Apple (só quando o jogador pede para restaurar). */
  sync?(): Promise<void>;
}

interface BillingPlugin {
  capabilities(): Promise<{ subs?: boolean }>;
  products(o: { ids: string[]; subs: string[] }): Promise<{
    products?: { id: string; price: string }[];
    plans?: (PlanOffer & { id: string })[];
  }>;
  buy(o: { id: string; offerToken?: string }): Promise<{
    purchase?: OwnedPurchase;
    cancelled?: boolean;
  }>;
  pending(): Promise<{ purchases: OwnedPurchase[] }>;
  acknowledge(o: { token: string }): Promise<void>;
  manage(o: { id: string }): Promise<void>;
  sync(): Promise<void>;
}
const Billing = billingPlugin as BillingPlugin;

const isPremium = (id: string) => id === NO_ADS_ID || id === PLUS_ID;

const nativeDriver: PremiumDriver = {
  supported: async () => {
    try {
      return !!(await Billing.capabilities()).subs;
    } catch {
      // App antigo: o método não existe no plugin.
      return false;
    }
  },
  products: async () => {
    const r = await Billing.products({
      ids: isIos() ? [] : [NO_ADS_ID],
      subs: [PLUS_ID],
    });
    return {
      noAds: r.products?.find((p) => p.id === NO_ADS_ID)?.price,
      plans: (r.plans ?? []).filter((p) => p.id === PLUS_ID),
    };
  },
  buy: async (id, offerToken) => {
    const r = await Billing.buy({ id, ...(offerToken && { offerToken }) });
    return r.cancelled ? undefined : r.purchase;
  },
  owned: async () =>
    ((await Billing.pending()).purchases ?? []).filter((p) =>
      isPremium(p.productId),
    ),
  acknowledge: (token) => Billing.acknowledge({ token }),
  verify: async (productId, token) => {
    await firebaseUid();
    const call = httpsCallable<
      { productId: string; token: string; store?: "apple" },
      { noAds?: boolean; plusUntil?: number; plan?: string | null }
    >(getFunctions(firebaseApp(), "us-central1"), "premiumPurchase");
    try {
      const { data } = await call({
        productId,
        token,
        ...(isIos() && { store: "apple" as const }),
      });
      if (data.noAds) return { noAds: true };
      if (data.plusUntil)
        return { plusUntil: data.plusUntil, plan: data.plan ?? undefined };
      return undefined;
    } catch (e) {
      // A Play respondeu que a assinatura não vale mais (expirou, reembolso).
      const code = (e as { code?: string }).code ?? "";
      if (code.endsWith("failed-precondition")) {
        const msg = (e as { message?: string }).message ?? "";
        if (msg.includes("expirada")) return "expired";
      }
      throw e;
    }
  },
  manage: () => Billing.manage({ id: PLUS_ID }),
  sync: async () => {
    if (isIos()) await Billing.sync();
  },
};

/**
 * Simulação para ver as telas no navegador de desenvolvimento
 * (`localStorage["wordquest.premiumSim"] = "1"`): compra na hora, sem Play nem servidor.
 */
function simDriver(): PremiumDriver {
  const month = 30 * 24 * 60 * 60_000;
  return {
    supported: async () => true,
    products: async () => ({
      noAds: "R$ 9,99",
      plans: [
        {
          plan: "anual",
          offerToken: "sim-anual",
          price: "R$ 39,99",
          micros: 39_990_000,
          period: "P1Y",
          trial: true,
          trialPeriod: "P3D",
        },
        {
          plan: "mensal",
          offerToken: "sim-mensal",
          price: "R$ 6,99",
          micros: 6_990_000,
          period: "P1M",
          trial: true,
          trialPeriod: "P3D",
        },
      ],
    }),
    buy: async (id, offerToken) => ({
      productId: id,
      token: `sim-${id}-${offerToken ?? ""}`,
      orderId: `sim-${Date.now()}`,
    }),
    owned: async () => [],
    acknowledge: async () => {},
    verify: async (id, token) =>
      id === NO_ADS_ID
        ? { noAds: true }
        : {
            plusUntil: Date.now() + (token.includes("anual") ? 12 : 1) * month,
            plan: token.includes("anual") ? "anual" : "mensal",
          },
    manage: async () => {},
  };
}

const simOn = () => {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem("wordquest.premiumSim") === "1";
  } catch {
    return false;
  }
};

let driver: PremiumDriver | undefined;
/** Troca o caminho da Play (testes). `undefined` volta ao normal. */
export function setPremiumDriver(d: PremiumDriver | undefined) {
  driver = d;
  restored = false;
  buying = false;
  usePremium.setState(initial());
}
const current = () =>
  driver ??
  (Capacitor.isNativePlatform()
    ? nativeDriver
    : simOn()
      ? simDriver()
      : undefined);

/** De onde a tela do Plus foi aberta (vai para a medição). */
export type PremiumSource =
  "loja" | "pacotes" | "tela_cheia" | "perfil" | "abertura";

interface PremiumStore {
  /** Preços carregados (vazio: nada de Plus nesta versão do app). */
  loaded: boolean;
  noAdsPrice?: string;
  plans: Partial<Record<PlusPlan, PlanOffer>>;
  open: boolean;
  source: PremiumSource;
  /** Produto sendo comprado. */
  busy?: string;
  /** Resultado da última compra, mostrado até fechar. */
  result?: { kind: "plus" | "noads" | "failed" | "unverified" };
}
const initial = (): PremiumStore => ({
  loaded: false,
  plans: {},
  open: false,
  source: "loja",
});
export const usePremium = create<PremiumStore>(initial);

/** O Plus ou o "Sem anúncios" estão à venda neste app (preços da Play carregados). */
export const premiumOnSale = (s: PremiumStore) =>
  s.loaded && (!!s.noAdsPrice || Object.keys(s.plans).length > 0);

let loading: Promise<void> | undefined;
/** Busca os preços na Play (uma vez). Sem o código nativo novo, fica tudo vazio. */
export function loadPremium(): Promise<void> {
  const d = current();
  if (!d || usePremium.getState().loaded) return Promise.resolve();
  return (loading ??= (async () => {
    try {
      if (!(await d.supported())) return;
      const r = await d.products();
      const plans: PremiumStore["plans"] = {};
      for (const p of r.plans)
        if (p.plan === "mensal" || p.plan === "anual") plans[p.plan] = p;
      usePremium.setState({ loaded: true, noAdsPrice: r.noAds, plans });
    } catch {
      /* Sem Play agora: tenta de novo na próxima vez. */
    } finally {
      loading = undefined;
    }
  })());
}

/** Abre a tela do Plus (e do "Sem anúncios"). */
export function openPremium(source: PremiumSource) {
  usePremium.setState({ open: true, source, result: undefined });
  track("plus_paywall_shown", { source });
}
export const closePremium = () =>
  usePremium.setState({ open: false, result: undefined });

/** Guarda no jogador o direito conferido. Devolve se ficou valendo. */
function apply(v: Verified | undefined, p: OwnedPurchase): boolean {
  if (!v) return false;
  const update = usePlayer.getState().update;
  if (v === "expired") {
    update((pl) => endPlus(pl));
    return false;
  }
  if ("noAds" in v) {
    // Presente só na compra nova (ainda não confirmada); restaurar não paga de novo.
    const gift = !p.acknowledged;
    if (gift && !usePlayer.getState().player.premium?.noAdsBonus)
      coinSource("sem_anuncios");
    update((pl) => grantNoAds(pl, gift));
  } else
    update((pl) => grantPlus(pl, v.plusUntil, v.plan, p.autoRenewing ?? true));
  return true;
}

/** Confere no servidor, guarda o direito e confirma a compra na Play. */
async function deliver(d: PremiumDriver, p: OwnedPurchase) {
  let v: Verified | undefined;
  try {
    v = await d.verify(p.productId, p.token);
  } catch {
    v = undefined;
  }
  const ok = apply(v, p);
  if (ok && !p.acknowledged) await d.acknowledge(p.token).catch(() => {});
  return ok;
}

let buying = false;
/** Compra o "Sem anúncios" (`noads`) ou um plano do Plus. */
export async function buyPremium(what: "noads" | PlusPlan): Promise<boolean> {
  const d = current();
  if (!d || buying) return false;
  const state = usePremium.getState();
  const productId = what === "noads" ? NO_ADS_ID : PLUS_ID;
  const offer = what === "noads" ? undefined : state.plans[what];
  if (what !== "noads" && !offer) return false;
  buying = true;
  usePremium.setState({ busy: what, result: undefined });
  const params = {
    product: productId,
    ...(offer && { plan: offer.plan, trial: !!offer.trial }),
    source: state.source,
  };
  track("plus_purchase_start", params);
  try {
    let p: OwnedPurchase | undefined;
    try {
      p = await d.buy(productId, offer?.offerToken);
    } catch (e) {
      const code = e instanceof Error ? e.message.slice(0, 40) : "";
      track("plus_purchase_fail", { ...params, reason: "play", code });
      usePremium.setState({ result: { kind: "failed" } });
      return false;
    }
    if (!p) {
      track("plus_purchase_cancel", params);
      return false;
    }
    if (!(await deliver(d, p))) {
      track("plus_purchase_fail", { ...params, reason: "verify" });
      usePremium.setState({ result: { kind: "unverified" } });
      return false;
    }
    track(what === "noads" ? "noads_purchased" : "plus_purchased", params);
    usePremium.setState({
      result: { kind: what === "noads" ? "noads" : "plus" },
    });
    return true;
  } finally {
    buying = false;
    usePremium.setState({ busy: undefined });
  }
}

let restored = false;
/**
 * Na abertura do app: confere as compras da conta Google. Assinatura ativa renova o prazo; quem
 * tinha o Plus e a Play não lista mais a assinatura perde a folga de renovação (o Plus acaba no fim
 * do período pago). "Sem anúncios" comprado em outro aparelho volta aqui.
 */
export async function restorePremium(
  manual = false,
  /** Buscar de novo na conta Apple (pode pedir a senha): só quando o jogador tocou em Restaurar. */
  sync = manual,
): Promise<boolean> {
  const d = current();
  if (!d || (restored && !manual)) return false;
  restored = true;
  try {
    if (!(await d.supported())) return false;
    // Sem a senha da conta Apple (ou sem rede), confere com o que o aparelho já sabe.
    if (sync) await d.sync?.().catch(() => {});
    const owned = await d.owned();
    let any = false;
    for (const p of owned) if (await deliver(d, p)) any = true;
    const pl = usePlayer.getState().player;
    if (pl.premium?.plusUntil && !owned.some((p) => p.productId === PLUS_ID))
      usePlayer
        .getState()
        .update((x) =>
          x.premium?.plusUntil
            ? { ...x, premium: { ...x.premium, plusRenews: false } }
            : x,
        );
    if (any) track("premium_restored", { manual, n: owned.length });
    return any;
  } catch {
    restored = false;
    return false;
  }
}

/** Abre a página da assinatura na Play. */
export function managePlus() {
  track("plus_manage");
  void current()
    ?.manage()
    .catch(() => {});
}
