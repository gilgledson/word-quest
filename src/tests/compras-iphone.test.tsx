/** Loja do iPhone: compras pela App Store, sem falar em Google Play nem em vídeos. */
import { Capacitor } from "@capacitor/core";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoinPacksHost, openCoinPacks } from "../features/CoinPacks";
import { PremiumHost, PremiumShopCard } from "../features/Premium";
import { Shop } from "../features/Shop";
import { grantPlus } from "../game/premium";
import { LANGS, setLang } from "../i18n";
import {
  loadPacks,
  setBillingDriver,
  type BillingDriver,
} from "../services/billing";
import {
  loadPremium,
  openPremium,
  setPremiumDriver,
  type PremiumDriver,
} from "../services/premium";
import { initialPlayer } from "../services/repository";
import { setAdDriver } from "../services/rewardedAds";
import { usePlayer } from "../stores/player";

let synced = 0;
const plus: PremiumDriver = {
  supported: async () => true,
  products: async () => ({
    plans: [
      {
        plan: "anual",
        offerToken: "plus_anual",
        price: "R$ 39,90",
        micros: 39_900_000,
        period: "P1Y",
        trial: true,
        trialPeriod: "P3D",
      },
    ],
  }),
  buy: async () => undefined,
  owned: async () => [],
  acknowledge: async () => {},
  verify: async () => undefined,
  manage: async () => {},
  sync: async () => void synced++,
};
const packs: BillingDriver = {
  products: async (ids) => ids.map((id) => ({ id, price: "R$ 4,90" })),
  buy: async () => undefined,
  pending: async () => [],
  consume: async () => {},
  verify: async () => undefined,
};

beforeEach(async () => {
  synced = 0;
  vi.spyOn(Capacitor, "getPlatform").mockReturnValue("ios");
  usePlayer.setState({ player: structuredClone(initialPlayer), ready: true });
  setBillingDriver(packs);
  setPremiumDriver(plus);
  // O iPhone não tem vídeo (sem isto, o modo de desenvolvimento simula um).
  setAdDriver({
    setup: async () => false,
    load: async () => false,
    show: async () => ({ earned: false, reason: "failed" }),
  });
  await Promise.all([loadPacks(), loadPremium()]);
});
afterEach(() => {
  cleanup();
  setBillingDriver(undefined);
  setPremiumDriver(undefined);
  setAdDriver(undefined);
  setLang("pt");
  vi.restoreAllMocks();
});

describe("compras no iPhone", () => {
  it.each(LANGS)("%s: nem Google Play nem vídeo nas telas de compra", (l) => {
    setLang(l);
    usePlayer.setState({
      player: grantPlus(
        structuredClone(initialPlayer),
        Date.now() + 1e9,
        "anual",
        true,
      ),
    });
    openCoinPacks("loja");
    openPremium("loja");
    const { container } = render(
      <MemoryRouter>
        <Shop />
        <CoinPacksHost />
        <PremiumHost />
      </MemoryRouter>,
    );
    const all =
      document.body.textContent +
      [...container.querySelectorAll("[aria-label]")]
        .map((e) => e.getAttribute("aria-label"))
        .join(" ");
    expect(all).toContain("App Store");
    expect(all).not.toMatch(/google|v[ií]d[eé]o/i);
  });

  it("assinatura mostra preço, renovação, privacidade e termos", () => {
    openPremium("loja");
    render(<PremiumHost />);
    expect(
      screen.getByText(/R\$ 39,90 por ano, na sua conta Apple/),
    ).toBeTruthy();
    expect(screen.getByText("Até 750 moedas de presente por dia")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Privacidade" })).toHaveAttribute(
      "href",
      "https://wordquest.com.br/privacidade/",
    );
    expect(
      screen.getByRole("link", { name: "Termos de uso" }).getAttribute("href"),
    ).toContain("apple.com");
    // Regra 3.1.2 da Apple: o valor cobrado aparece com mais destaque que o teste grátis.
    const plan = screen.getByRole("radio", { name: /Anual/ });
    expect(plan.querySelector(".plus-plan-main")).toHaveTextContent(
      "R$ 39,90/ano",
    );
    expect(plan.querySelector("small")).toHaveTextContent("3 dias grátis");
    expect(document.querySelector(".plus-trial-hero")).toBeNull();
    // Sem anúncios no iPhone: não há o que vender.
    expect(screen.queryByText("Só tirar os anúncios")).toBeNull();
  });

  it("Restaurar compras busca na conta Apple e avisa quando não há nada", async () => {
    openPremium("loja");
    render(<PremiumHost />);
    fireEvent.click(screen.getByRole("button", { name: "Restaurar compras" }));
    await waitFor(() =>
      expect(
        screen.getByText("Nenhuma compra encontrada nesta conta Apple."),
      ).toBeTruthy(),
    );
    expect(synced).toBe(1);
  });

  it("o banner da loja não promete tirar anúncios", () => {
    const { container } = render(<PremiumShopCard />);
    expect(container.innerHTML).toContain("/art/plus/topo-pt.webp");
    expect(container.innerHTML).not.toContain("banner-pt");
  });

  it("quem não é Plus não vê o cartão das moedas do dia", () => {
    render(
      <MemoryRouter>
        <Shop />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Moedas grátis")).toBeNull();
  });
});
