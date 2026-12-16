import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NO_ADS_ID as SERVER_NO_ADS,
  PLUS_ID as SERVER_PLUS,
  noAdsValid,
  plusEntitlement,
} from "../../functions/iap.js";
import { today } from "../data/catalog";
import {
  adFree,
  boostDaily,
  boostDuel,
  endPlus,
  grantNoAds,
  grantPlus,
  isPlus,
  NO_ADS_ID,
  PLUS_ID,
  plusHintCost,
  plusNudgeDue,
  PREMIUM,
  yearlySaving,
} from "../game/premium";
import { claimReward } from "../game/loginReward";
import {
  buyPremium,
  openPremium,
  restorePremium,
  setPremiumDriver,
  loadPremium,
  usePremium,
  type OwnedPurchase,
  type PremiumDriver,
  type Verified,
} from "../services/premium";
import {
  noteDuelEnd,
  playAdBreakIfDue,
  setBreakDriver,
} from "../services/interstitialAds";
import { setAdDriver, watchRewarded } from "../services/rewardedAds";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import { PremiumHost, PremiumShopCard } from "../features/Premium";
import { FramedAvatar } from "../components/FrameArt";
import { profileOf } from "../services/profile";

const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});

const NOW = Date.UTC(2026, 11, 7, 12);
const DAY = 24 * 60 * 60_000;
const player = (over: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  coins: 100,
  tutorialDone: true,
  ...over,
});
const plusPlayer = (until = NOW + 30 * DAY, renews = true) =>
  grantPlus(player(), until, "mensal", renews);

afterEach(() => {
  tracked.length = 0;
  cleanup();
  vi.restoreAllMocks();
});

describe("regras do Plus e do Sem anúncios", () => {
  it("o jogo e a Function usam os mesmos ids da Play", () => {
    expect(NO_ADS_ID).toBe(SERVER_NO_ADS);
    expect(PLUS_ID).toBe(SERVER_PLUS);
  });

  it("o Plus vale até o fim do período, com folga só se renova", () => {
    expect(isPlus(player(), NOW)).toBe(false);
    const p = plusPlayer(NOW + DAY);
    expect(isPlus(p, NOW)).toBe(true);
    expect(isPlus(p, NOW + DAY + 1)).toBe(true); // folga da renovação
    expect(isPlus(p, NOW + DAY + PREMIUM.graceMs)).toBe(false);
    const cancelled = plusPlayer(NOW + DAY, false);
    expect(isPlus(cancelled, NOW + DAY + 1)).toBe(false);
    expect(isPlus(endPlus(p), NOW)).toBe(false);
  });

  it("sem anúncios: Plus ou a compra única", () => {
    expect(adFree(player(), NOW)).toBe(false);
    expect(adFree(plusPlayer(), NOW)).toBe(true);
    expect(adFree(grantNoAds(player()), NOW)).toBe(true);
  });

  it("o Sem anúncios dá as moedas de presente uma vez só", () => {
    const once = grantNoAds(player());
    expect(once.coins).toBe(100 + PREMIUM.noAdsBonus);
    expect(grantNoAds(once).coins).toBe(once.coins);
    // Restaurada (compra antiga, já confirmada): sem presente.
    expect(grantNoAds(player(), false)).toMatchObject({
      coins: 100,
      premium: { noAds: true },
    });
    // Restaurar em outro aparelho que já tinha o presente marcado não paga de novo.
    expect(grantNoAds(player({ premium: { noAdsBonus: true } })).coins).toBe(
      100,
    );
  });

  it("benefícios: +50% na vitória e no empate, diário em dobro, 1ª dica grátis", () => {
    expect(boostDuel(30, true)).toBe(45);
    expect(boostDuel(15, true)).toBe(23);
    expect(boostDuel(10, true)).toBe(15);
    expect(boostDuel(0, true)).toBe(0);
    expect(boostDuel(30, false)).toBe(30);
    expect(boostDaily(40, true)).toBe(80);
    expect(claimReward(player({ coins: 0 }), DAYSTR, 2).coins).toBe(20);
    expect(plusHintCost(20, 0, true)).toBe(0);
    expect(plusHintCost(40, 1, true)).toBe(40);
    expect(plusHintCost(20, 0, false)).toBe(20);
    expect(plusHintCost(undefined, 3, true)).toBeUndefined();
  });

  it("o convite do Plus depois da tela cheia sai uma vez por dia, só para quem joga há 3 dias e não para quem já pagou", () => {
    expect(plusNudgeDue(player(), DAYSTR, 3, NOW)).toBe(true);
    expect(plusNudgeDue(player(), DAYSTR, 2, NOW)).toBe(false);
    expect(plusNudgeDue(player({ plusNudge: DAYSTR }), DAYSTR, 3, NOW)).toBe(
      false,
    );
    expect(plusNudgeDue(plusPlayer(), DAYSTR, 3, NOW)).toBe(false);
  });

  it("economia do plano anual", () => {
    expect(yearlySaving(6_990_000, 39_990_000)).toBe(52);
    expect(yearlySaving(undefined, 39_990_000)).toBeUndefined();
  });
});
const DAYSTR = "2026-12-07";

describe("Function premiumPurchase", () => {
  it("Sem anúncios vale com a compra paga", () => {
    expect(noAdsValid({ purchaseState: 0, consumptionState: 0 })).toBe(true);
    expect(noAdsValid({ purchaseState: 1 })).toBe(false);
    expect(noAdsValid(null)).toBe(false);
  });

  it("assinatura: ativa, em carência ou cancelada valem até o fim do período", () => {
    const sub = (state: string, expiry: string) => ({
      subscriptionState: state,
      testPurchase: {},
      lineItems: [
        {
          productId: "plus",
          expiryTime: expiry,
          offerDetails: { basePlanId: "anual" },
        },
      ],
    });
    const later = new Date(NOW + 10 * DAY).toISOString();
    expect(
      plusEntitlement(sub("SUBSCRIPTION_STATE_ACTIVE", later), NOW),
    ).toEqual({ until: NOW + 10 * DAY, plan: "anual", test: true });
    expect(
      plusEntitlement(sub("SUBSCRIPTION_STATE_CANCELED", later), NOW)?.until,
    ).toBe(NOW + 10 * DAY);
    expect(
      plusEntitlement(sub("SUBSCRIPTION_STATE_IN_GRACE_PERIOD", later), NOW),
    ).toBeTruthy();
    expect(
      plusEntitlement(sub("SUBSCRIPTION_STATE_EXPIRED", later), NOW),
    ).toBeUndefined();
    expect(
      plusEntitlement(sub("SUBSCRIPTION_STATE_ON_HOLD", later), NOW),
    ).toBeUndefined();
    const past = new Date(NOW - 1).toISOString();
    expect(
      plusEntitlement(sub("SUBSCRIPTION_STATE_ACTIVE", past), NOW),
    ).toBeUndefined();
  });
});

/** Play e servidor falsos: guardam o que foi comprado e confirmado. */
function fakePlay(over: Partial<PremiumDriver> = {}) {
  const acked: string[] = [];
  let owned: OwnedPurchase[] = [];
  let verdict: (id: string, token: string) => Verified | undefined = (id) =>
    id === NO_ADS_ID
      ? { noAds: true }
      : { plusUntil: Date.now() + 30 * DAY, plan: "anual" };
  const d: PremiumDriver = {
    supported: async () => true,
    products: async () => ({
      noAds: "R$ 9,99",
      plans: [
        {
          plan: "anual",
          offerToken: "tok-anual",
          price: "R$ 39,99",
          micros: 39_990_000,
          period: "P1Y",
          trial: true,
          trialPeriod: "P3D",
        },
        {
          plan: "mensal",
          offerToken: "tok-mensal",
          price: "R$ 6,99",
          micros: 6_990_000,
          period: "P1M",
        },
      ],
    }),
    buy: async (id, offerToken) => ({
      productId: id,
      token: `t-${id}-${offerToken ?? ""}`,
      orderId: `GPA.${id}`,
      autoRenewing: id === PLUS_ID,
    }),
    owned: async () => owned,
    acknowledge: async (t) => void acked.push(t),
    verify: async (id, token) => verdict(id, token),
    manage: async () => {},
    ...over,
  };
  return {
    d,
    acked,
    setOwned: (o: OwnedPurchase[]) => (owned = o),
    setVerdict: (v: typeof verdict) => (verdict = v),
  };
}

describe("compra e restauração", () => {
  beforeEach(() => {
    usePlayer.setState({ player: player(), ready: true });
  });
  afterEach(() => setPremiumDriver(undefined));

  it("comprar o Plus anual: confere, guarda e só então confirma na Play", async () => {
    const play = fakePlay();
    setPremiumDriver(play.d);
    await loadPremium();
    expect(usePremium.getState().plans.anual?.trial).toBe(true);
    openPremium("loja");
    expect(await buyPremium("anual")).toBe(true);
    const p = usePlayer.getState().player;
    expect(isPlus(p)).toBe(true);
    expect(p.premium).toMatchObject({ plusPlan: "anual", plusRenews: true });
    expect(play.acked).toEqual([`t-${PLUS_ID}-tok-anual`]);
    expect(usePremium.getState().result).toEqual({ kind: "plus" });
    expect(tracked.map((e) => e.name)).toEqual([
      "plus_paywall_shown",
      "plus_purchase_start",
      "plus_purchased",
    ]);
    expect(tracked[1].params).toMatchObject({
      product: "plus",
      plan: "anual",
      trial: true,
      source: "loja",
    });
  });

  it("compra não conferida não vale nem é confirmada (a Play devolve o dinheiro)", async () => {
    const play = fakePlay({ verify: async () => undefined });
    setPremiumDriver(play.d);
    await loadPremium();
    expect(await buyPremium("mensal")).toBe(false);
    expect(isPlus(usePlayer.getState().player)).toBe(false);
    expect(play.acked).toEqual([]);
    expect(usePremium.getState().result).toEqual({ kind: "unverified" });
  });

  it("fechar a tela da Play não muda nada", async () => {
    setPremiumDriver(fakePlay({ buy: async () => undefined }).d);
    await loadPremium();
    expect(await buyPremium("noads")).toBe(false);
    expect(usePlayer.getState().player.premium).toBeUndefined();
    expect(tracked.at(-1)?.name).toBe("plus_purchase_cancel");
  });

  it("Sem anúncios: moedas de presente e restaurado em outro aparelho sem pagar de novo", async () => {
    const play = fakePlay();
    setPremiumDriver(play.d);
    await loadPremium();
    await buyPremium("noads");
    expect(usePlayer.getState().player.coins).toBe(100 + PREMIUM.noAdsBonus);
    // Outro aparelho, mesma conta Google: a compra volta na abertura.
    usePlayer.setState({ player: player({ coins: 50 }) });
    play.setOwned([
      {
        productId: NO_ADS_ID,
        token: "t1",
        orderId: "GPA.1",
        acknowledged: true,
      },
    ]);
    expect(await restorePremium(true)).toBe(true);
    const p = usePlayer.getState().player;
    expect(p.premium?.noAds).toBe(true);
    // Restaurar não paga o presente de novo nem confirma a compra outra vez.
    expect(p.coins).toBe(50);
    expect(play.acked).toEqual([`t-${NO_ADS_ID}-`]);
  });

  it("assinatura que sumiu da conta perde a folga; a expirada acaba na hora", async () => {
    const play = fakePlay();
    setPremiumDriver(play.d);
    usePlayer.setState({ player: plusPlayer(Date.now() + DAY) });
    play.setOwned([]);
    await restorePremium(true);
    expect(usePlayer.getState().player.premium?.plusRenews).toBe(false);
    play.setOwned([
      { productId: PLUS_ID, token: "s", orderId: "GPA.s", acknowledged: true },
    ]);
    play.setVerdict(() => "expired");
    await restorePremium(true);
    expect(isPlus(usePlayer.getState().player)).toBe(false);
  });

  it("app antigo (sem assinatura no código nativo): nada à venda", async () => {
    setPremiumDriver(fakePlay({ supported: async () => false }).d);
    await loadPremium();
    expect(usePremium.getState().loaded).toBe(false);
    render(
      <MemoryRouter>
        <PremiumShopCard />
      </MemoryRouter>,
    );
    expect(screen.queryByText("WordQuest Plus")).toBeNull();
  });
});

describe("tela do Plus", () => {
  beforeEach(() => {
    usePlayer.setState({ player: player(), ready: true });
  });
  afterEach(() => setPremiumDriver(undefined));

  it("cartão da loja abre os planos com o teste grátis e o anual em destaque", async () => {
    setPremiumDriver(fakePlay().d);
    await act(async () => {
      render(
        <MemoryRouter>
          <PremiumShopCard />
          <PremiumHost />
        </MemoryRouter>,
      );
      await loadPremium();
    });
    fireEvent.click(screen.getByRole("button", { name: /WordQuest Plus/ }));
    expect(screen.getByRole("radio", { name: /Anual/ })).toHaveProperty(
      "ariaChecked",
      "true",
    );
    expect(screen.getByText("-52%")).toBeTruthy();
    // O teste grátis vem em destaque: no topo e, no plano que tem, antes do preço.
    expect(screen.getByText("Experimente 3 dias grátis")).toBeTruthy();
    expect(
      screen.getByText("Nada é cobrado agora. Cancele quando quiser."),
    ).toBeTruthy();
    const anual = screen.getByRole("radio", { name: /Anual/ });
    expect(anual.textContent).toContain("3 dias grátis");
    expect(anual.textContent).toContain("depois R$ 39,99/ano");
    expect(screen.getByRole("radio", { name: /Mensal/ }).textContent).toContain(
      "R$ 6,99/mês",
    );
    expect(
      screen.getByRole("button", { name: "Começar 3 dias grátis" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Renova sozinho; cancele quando quiser/),
    ).toBeTruthy();
    // O mensal não tem teste neste jogador.
    fireEvent.click(screen.getByRole("radio", { name: /Mensal/ }));
    expect(screen.getByRole("button", { name: "Assinar" })).toBeTruthy();
    // Sem o vídeo de tela cheia no app, nem "Sem anúncios" à venda nem o benefício de não ver vídeos.
    expect(screen.queryByRole("button", { name: "R$ 9,99" })).toBeNull();
    expect(screen.queryByText("Sem vídeos entre as partidas")).toBeNull();
    expect(screen.getByText("+50% de moedas em cada vitória")).toBeTruthy();
  });

  it("com o vídeo de tela cheia ligado, vende o Sem anúncios e mostra o benefício", async () => {
    const { ADS_CONFIG } = await import("../services/adsConfig");
    const config = ADS_CONFIG as { interstitialEnabled: boolean };
    const before = config.interstitialEnabled;
    config.interstitialEnabled = true;
    try {
      setPremiumDriver(fakePlay().d);
      await act(async () => {
        render(
          <MemoryRouter>
            <PremiumShopCard />
            <PremiumHost />
          </MemoryRouter>,
        );
        await loadPremium();
      });
      fireEvent.click(screen.getByRole("button", { name: /WordQuest Plus/ }));
      expect(screen.getByText("Sem vídeos entre as partidas")).toBeTruthy();
      expect(screen.getByRole("button", { name: "R$ 9,99" })).toBeTruthy();
    } finally {
      config.interstitialEnabled = before;
    }
  });
});

describe("anúncios e moedas de quem pagou", () => {
  beforeEach(() => {
    setAdDriver({
      setup: async () => true,
      load: async () => false,
      show: async () => ({ earned: false, reason: "x" }),
    });
  });
  afterEach(() => {
    setBreakDriver(undefined);
    setAdDriver(undefined);
  });

  it("sem tela cheia para quem tem o Sem anúncios", async () => {
    let shows = 0;
    setBreakDriver({
      load: async () => true,
      show: async () => {
        shows++;
        return { shown: true };
      },
    });
    usePlayer.setState({ player: grantNoAds(player()) });
    for (let i = 0; i < 4; i++) {
      noteDuelEnd();
      await playAdBreakIfDue();
    }
    expect(shows).toBe(0);
  });

  it("Plus pega as moedas do vídeo sem assistir, dentro do limite do dia", async () => {
    usePlayer.setState({ player: plusPlayer(Date.now() + DAY) });
    const o = await watchRewarded("shop", 50);
    expect(o).toEqual({ earned: true });
    const p = usePlayer.getState().player;
    expect(p.coins).toBe(150);
    expect(p.rewarded).toMatchObject({ date: today(), count: 1 });
    for (let i = 0; i < 4; i++) await watchRewarded("shop", 50);
    expect((await watchRewarded("shop", 50)).earned).toBe(false);
    expect(usePlayer.getState().player.coins).toBe(350);
  });
});

describe("convite do Plus para quem já joga há alguns dias", () => {
  it("a partir de 3 dias de jogo, uma vez, depois do tutorial e só para quem vê anúncios", async () => {
    const { plusOpenDue } = await import("../game/premium");
    expect(plusOpenDue(player(), 1, NOW)).toBe(false);
    expect(plusOpenDue(player(), 2, NOW)).toBe(false);
    expect(plusOpenDue(player(), 3, NOW)).toBe(true);
    expect(plusOpenDue(player(), 9, NOW)).toBe(true);
    expect(plusOpenDue(player({ plusOpenShown: true }), 3, NOW)).toBe(false);
    expect(plusOpenDue(player({ tutorialDone: false }), 3, NOW)).toBe(false);
    expect(plusOpenDue(plusPlayer(), 3, NOW)).toBe(false);
    expect(plusOpenDue(grantNoAds(player()), 3, NOW)).toBe(false);
  });

  it("não abre sozinho para quem só jogou em 1 ou 2 dias", async () => {
    vi.useFakeTimers();
    try {
      setPremiumDriver(fakePlay().d);
      usePlayer.setState({
        player: player({
          appOpens: 5,
          loginReward: { last: today(), day: 1 },
        }),
        ready: true,
      });
      const { PlusOpenFlow } = await import("../features/Premium");
      await act(async () => {
        await loadPremium();
        render(<PlusOpenFlow />);
      });
      await act(async () => {
        vi.advanceTimersByTime(1600);
      });
      expect(usePremium.getState().open).toBe(false);
      expect(usePlayer.getState().player.plusOpenShown).toBeFalsy();
    } finally {
      vi.useRealTimers();
      setPremiumDriver(undefined);
    }
  });

  it("abre sozinho na tela inicial quando não há outra janela", async () => {
    vi.useFakeTimers();
    try {
      setPremiumDriver(fakePlay().d);
      usePlayer.setState({
        player: player({
          appOpens: 2,
          loginReward: { last: today(), day: 1 },
          history: [
            { date: "2026-12-01T10:00:00Z" },
            { date: "2026-12-02T10:00:00Z" },
          ] as Player["history"],
        }),
        ready: true,
      });
      const { PlusOpenFlow } = await import("../features/Premium");
      await act(async () => {
        await loadPremium();
        render(<PlusOpenFlow />);
      });
      await act(async () => {
        vi.advanceTimersByTime(1600);
      });
      expect(usePremium.getState()).toMatchObject({
        open: true,
        source: "abertura",
      });
      expect(usePlayer.getState().player.plusOpenShown).toBe(true);
    } finally {
      vi.useRealTimers();
      setPremiumDriver(undefined);
    }
  });
});

describe("selo do Plus no avatar", () => {
  it("o rosto de quem assina leva o selo; o de quem não assina, não", () => {
    const { container, rerender } = render(
      <FramedAvatar opponent={{ id: "jogador" }} size={60} plus />,
    );
    expect(container.querySelector(".plus-stamp")).not.toBeNull();
    rerender(<FramedAvatar opponent={{ id: "jogador" }} size={60} />);
    expect(container.querySelector(".plus-stamp")).toBeNull();
  });

  it("o perfil público diz que é Plus só enquanto a assinatura vale", () => {
    expect(profileOf(plusPlayer(), NOW).plus).toBe(true);
    expect(
      profileOf(plusPlayer(NOW - 5 * DAY, false), NOW).plus,
    ).toBeUndefined();
    expect(profileOf(player(), NOW).plus).toBeUndefined();
  });
});
