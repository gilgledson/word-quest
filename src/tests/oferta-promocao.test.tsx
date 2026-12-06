import { act, cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PACK_COINS } from "../../functions/iap.js";
import { mergeCloud, parseCloud, toCloud } from "../game/cloudSave";
import {
  OFFER_MS,
  countdown,
  offerExpired,
  parsePrice,
  startOffer,
  starterDeal,
} from "../game/starterOffer";
import {
  resetBillingForTests,
  setBillingDriver,
  type BillingDriver,
} from "../services/billing";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import {
  CoinPacksHost,
  StarterOfferBanner,
  openCoinPacks,
  usePacksUi,
} from "../features/CoinPacks";

// A oferta de início como promoção: prazo de verdade (começa na primeira vez que aparece e não
// recomeça) e o preço normal riscado, calculado do pacote de 400 no formato que a Play manda.
const player = (over: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  coins: 100,
  firstDay: "2000-01-01",
  ...over,
});

describe("Preço normal e desconto", () => {
  it.each([
    ["R$ 4,99", "R$ 4,99", "R$ 7,49", 33],
    ["ARS 600,00", "ARS 1.400,00", "ARS 2.100,00", 71],
    ["CLP 500", "CLP 1.100", "CLP 1.650", 69],
    ["COP 2.000", "COP 3.000", "COP 4.500", 55],
    ["MX$10.00", "MX$20.00", "MX$30.00", 66],
    ["PEN 1,50", "PEN 3,09", "PEN 4,64", 67],
    ["₹10.00", "₹10.00", "₹15.00", 33],
    ["US$ 0.89", "US$ 1,234.50", "US$ 1,851.75", 99],
  ])("oferta %s, 400 por %s: normal %s", (offer, base, regular, off) => {
    expect(starterDeal(offer, 600, base, 400)).toEqual({ regular, off });
  });
  it("sem desconto de verdade (ou sem preço legível), nada de riscado", () => {
    expect(starterDeal("R$ 6", 600, "R$ 4", 400)).toBeUndefined();
    expect(starterDeal("R$ 9,99", 600, "R$ 4,99", 400)).toBeUndefined();
    expect(starterDeal("grátis", 600, "R$ 4,99", 400)).toBeUndefined();
    expect(starterDeal(undefined, 600, "R$ 4,99", 400)).toBeUndefined();
  });
  it("lê os separadores do texto da Play", () => {
    expect(parsePrice("ARS 1.400,00")).toMatchObject({
      value: 1400,
      decimals: 2,
      dec: ",",
      thou: ".",
    });
    expect(parsePrice("CLP 1.100")).toMatchObject({ value: 1100, decimals: 0 });
    expect(parsePrice("1,29 €")).toMatchObject({ value: 1.29, after: " €" });
  });
});

describe("Prazo", () => {
  it("começa uma vez só e acaba em 48 horas", () => {
    const seen = startOffer(player(), 1000);
    expect(seen.offerUntil).toBe(1000 + OFFER_MS);
    expect(startOffer(seen, 5000).offerUntil).toBe(1000 + OFFER_MS);
    expect(offerExpired(seen, 1000 + OFFER_MS - 1)).toBe(false);
    expect(offerExpired(seen, 1000 + OFFER_MS)).toBe(true);
    expect(offerExpired(player())).toBe(false);
  });
  it("o relógio mostra horas, minutos e segundos", () => {
    expect(countdown(OFFER_MS)).toBe("48:00:00");
    expect(countdown(61_500)).toBe("00:01:02");
    expect(countdown(-5)).toBe("00:00:00");
  });
  it("trocar de aparelho não recomeça o prazo (vale o que termina antes)", () => {
    const save = parseCloud(
      JSON.stringify(toCloud(player({ offerUntil: 500 }))),
    )!;
    expect(save.offerUntil).toBe(500);
    expect(mergeCloud(player(), save).offerUntil).toBe(500);
    expect(mergeCloud(player({ offerUntil: 300 }), save).offerUntil).toBe(300);
    expect(
      mergeCloud(player(), parseCloud(JSON.stringify(toCloud(player())))!),
    ).not.toHaveProperty("offerUntil");
  });
});

/** Play de mentira com os preços da Argentina. */
function fakePlay() {
  const prices: Record<string, string> = {
    oferta_inicio: "ARS 600,00",
    moedas_400: "ARS 1.400,00",
    moedas_1000: "ARS 2.850,00",
    moedas_2500: "ARS 5.700,00",
  };
  const driver: BillingDriver = {
    products: async (ids) => ids.map((id) => ({ id, price: prices[id] })),
    buy: async (id) => ({ productId: id, token: "t", orderId: "GPA.1" }),
    pending: async () => [],
    consume: async () => {},
    verify: async (p) => PACK_COINS[p.productId],
  };
  setBillingDriver(driver);
}
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
const home = () =>
  render(
    <MemoryRouter>
      <StarterOfferBanner />
      <CoinPacksHost />
    </MemoryRouter>,
  );

beforeEach(() => {
  resetBillingForTests();
  usePacksUi.setState({ open: false, busy: undefined, result: undefined });
  fakePlay();
});
afterEach(() => {
  cleanup();
  setBillingDriver(undefined);
});

describe("Na tela", () => {
  it("o banner mostra o desconto, o preço normal riscado e o tempo que falta", async () => {
    usePlayer.setState({ player: player(), ready: true });
    home();
    await settle();
    const banner = screen.getByRole("region", { name: "Oferta de início" });
    expect(banner).toHaveTextContent("-71%");
    expect(
      within(banner).getByLabelText("Preço normal: ARS 2.100,00"),
    ).toBeTruthy();
    expect(banner).toHaveTextContent(/(47:59:59|48:00:00)/);
    expect(within(banner).getByLabelText(/^Termina em/)).toBeTruthy();
    const until = usePlayer.getState().player.offerUntil!;
    expect(until - Date.now()).toBeGreaterThan(OFFER_MS - 5000);
  });
  it("na lista de pacotes também (e o prazo começa ao abrir)", async () => {
    usePlayer.setState({
      player: player({ firstDay: undefined }),
      ready: true,
    });
    home();
    await settle();
    act(() => openCoinPacks("loja"));
    await settle();
    const sheet = screen.getByRole("dialog", { name: "Pacotes de moedas" });
    expect(sheet).toHaveTextContent("-71%");
    expect(within(sheet).getByLabelText(/^Termina em/)).toBeTruthy();
    expect(usePlayer.getState().player.offerUntil).toBeDefined();
  });
  it("depois do prazo a oferta some do banner e da lista", async () => {
    usePlayer.setState({
      player: player({ offerUntil: Date.now() - 1 }),
      ready: true,
    });
    home();
    await settle();
    expect(
      screen.queryByRole("region", { name: "Oferta de início" }),
    ).toBeNull();
    act(() => openCoinPacks("loja"));
    await settle();
    const sheet = screen.getByRole("dialog", { name: "Pacotes de moedas" });
    expect(within(sheet).queryByText("Oferta de início")).toBeNull();
    expect(
      within(sheet).getAllByRole("button", { name: /^Comprar/ }),
    ).toHaveLength(3);
  });
});
