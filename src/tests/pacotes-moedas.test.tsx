import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PACK_COINS, purchaseKey, purchaseValid } from "../../functions/iap.js";
import { COIN_PACKS, creditPack, packsFor } from "../game/coinPacks";
import { mergeCloud, parseCloud, toCloud } from "../game/cloudSave";
import {
  buyPack,
  resetBillingForTests,
  resumePurchases,
  setBillingDriver,
  type BillingDriver,
  type Purchase,
} from "../services/billing";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import { Shop } from "../features/Shop";
import {
  CoinPacksHost,
  StarterOfferBanner,
  usePacksUi,
} from "../features/CoinPacks";
import { Wallet } from "../components/Layout";
import { today } from "../data/catalog";

const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});
afterEach(() => {
  tracked.length = 0;
});

// Pacotes de moedas pagos pela Google Play: o servidor confere a compra, o jogo soma as moedas uma
// vez só por pedido e só então consome o produto.
const player = (over: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  coins: 100,
  ...over,
});

describe("Regras dos pacotes", () => {
  it("o servidor e o jogo têm os mesmos pacotes e moedas", () => {
    expect(Object.fromEntries(COIN_PACKS.map((p) => [p.id, p.coins]))).toEqual(
      PACK_COINS,
    );
  });
  it("cada pedido entrega uma vez só", () => {
    const once = creditPack(player(), "moedas_1000", "GPA.1", 1000);
    expect(once.coins).toBe(1100);
    expect(creditPack(once, "moedas_1000", "GPA.1", 1000).coins).toBe(1100);
    expect(creditPack(once, "moedas_1000", "GPA.2", 1000).coins).toBe(2100);
  });
  it("a oferta de início some depois de comprada", () => {
    expect(packsFor(player()).map((p) => p.id)).toContain("oferta_inicio");
    const bought = creditPack(player(), "oferta_inicio", "GPA.3", 600);
    expect(packsFor(bought).map((p) => p.id)).not.toContain("oferta_inicio");
  });
  it("a Function só aceita compra paga e ainda não consumida", () => {
    expect(purchaseValid({ purchaseState: 0, consumptionState: 0 })).toBe(true);
    expect(purchaseValid({ purchaseState: 0, consumptionState: 1 })).toBe(
      false,
    );
    expect(purchaseValid({ purchaseState: 1, consumptionState: 0 })).toBe(
      false,
    );
    expect(purchaseValid({ purchaseState: 2 })).toBe(false);
    expect(purchaseValid(null)).toBe(false);
    expect(purchaseKey("GPA.1234-5678.9")).toBe("GPA_1234-5678_9");
  });
  it("a oferta de início e os pedidos acompanham a conta na nuvem", () => {
    const phone = creditPack(player(), "oferta_inicio", "GPA.9", 600);
    const save = parseCloud(JSON.stringify(toCloud(phone)))!;
    const other = mergeCloud(player({ coins: 50 }), save);
    expect(other.coins).toBe(700);
    expect(other.starterBought).toBe(true);
    expect(other.iapOrders).toEqual(["GPA.9"]);
  });
});

/** Play de mentira: guarda o que foi consumido e o que o servidor respondeu. */
function fakePlay(over: Partial<BillingDriver> = {}) {
  const consumed: string[] = [];
  let n = 0;
  const driver: BillingDriver = {
    products: async (ids) =>
      ids.map((id) => ({ id, price: `R$ ${PACK_COINS[id] / 100}` })),
    buy: async (id): Promise<Purchase> => ({
      productId: id,
      token: `tok-${++n}`,
      orderId: `GPA.${n}`,
    }),
    pending: async () => [],
    consume: async (token) => {
      consumed.push(token);
    },
    verify: async (p) => PACK_COINS[p.productId],
    ...over,
  };
  setBillingDriver(driver);
  return { consumed };
}

beforeEach(() => {
  resetBillingForTests();
  usePacksUi.setState({ open: false, busy: undefined, result: undefined });
  usePlayer.setState({ player: player(), ready: true });
});
afterEach(() => {
  cleanup();
  setBillingDriver(undefined);
});

describe("Compra", () => {
  it("paga e conferida: soma as moedas e consome", async () => {
    const play = fakePlay();
    expect(await buyPack("moedas_1000")).toEqual({ ok: true, coins: 1000 });
    expect(usePlayer.getState().player.coins).toBe(1100);
    expect(play.consumed).toEqual(["tok-1"]);
  });
  it("desistiu na tela da Play: nada muda", async () => {
    const play = fakePlay({ buy: async () => undefined });
    expect(await buyPack("moedas_400")).toEqual({
      ok: false,
      reason: "cancelled",
    });
    expect(usePlayer.getState().player.coins).toBe(100);
    expect(play.consumed).toEqual([]);
    // App nativo antigo não diz o motivo.
    expect(
      tracked.find((e) => e.name === "coins_purchase_cancel")?.params,
    ).toEqual({
      product: "moedas_400",
      reason: "unknown",
    });
  });
  it.each(["user", "pending"] as const)(
    "sem compra, registra o motivo que a Play deu (%s)",
    async (why) => {
      fakePlay({ buy: async () => ({ cancelled: why }) });
      expect(await buyPack("moedas_1000")).toEqual({
        ok: false,
        reason: "cancelled",
      });
      expect(usePlayer.getState().player.coins).toBe(100);
      expect(
        tracked.find((e) => e.name === "coins_purchase_cancel")?.params,
      ).toEqual({
        product: "moedas_1000",
        reason: why,
      });
    },
  );
  it("erro da Play: registra o código", async () => {
    fakePlay({
      buy: async () => {
        throw new Error("play 6");
      },
    });
    expect(await buyPack("moedas_400")).toEqual({
      ok: false,
      reason: "failed",
    });
    expect(
      tracked.find((e) => e.name === "coins_purchase_fail")?.params,
    ).toEqual({
      product: "moedas_400",
      reason: "play",
      code: "play 6",
    });
  });
  it("o servidor não confirmou: sem moedas e sem consumir (volta na próxima abertura)", async () => {
    const play = fakePlay({
      verify: async () => {
        throw new Error("offline");
      },
    });
    expect(await buyPack("moedas_400")).toEqual({
      ok: false,
      reason: "unverified",
    });
    expect(usePlayer.getState().player.coins).toBe(100);
    expect(play.consumed).toEqual([]);
  });
  it("compra que ficou para trás é entregue na abertura, uma vez", async () => {
    const left = { productId: "moedas_2500", token: "tok-x", orderId: "GPA.x" };
    const play = fakePlay({ pending: async () => [left] });
    expect(await resumePurchases()).toBe(2500);
    expect(usePlayer.getState().player.coins).toBe(2600);
    expect(play.consumed).toEqual(["tok-x"]);
    // Mesmo pedido de novo (o consumo falhou da outra vez): não soma outra vez, mas consome.
    resetBillingForTests();
    expect(await resumePurchases()).toBe(0);
    expect(usePlayer.getState().player.coins).toBe(2600);
    expect(play.consumed).toEqual(["tok-x", "tok-x"]);
  });
});

const shop = () =>
  render(
    <MemoryRouter initialEntries={["/loja"]}>
      <Shop />
      <CoinPacksHost />
    </MemoryRouter>,
  );
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });

describe("Loja", () => {
  it("sem a Play (navegador), não há botão de moedas", async () => {
    shop();
    await settle();
    expect(
      screen.queryByRole("button", { name: /comprar moedas/i }),
    ).toBeNull();
  });
  it("abre os pacotes com o preço da Play e mostra o resultado da compra", async () => {
    fakePlay();
    shop();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /comprar moedas/i }));
    const sheet = screen.getByRole("dialog", { name: "Pacotes de moedas" });
    expect(within(sheet).getByText("Oferta de início")).toBeTruthy();
    expect(
      within(sheet).getAllByRole("button", { name: /^Comprar .* por R\$/ }),
    ).toHaveLength(4);
    await act(async () => {
      fireEvent.click(
        within(sheet).getByRole("button", {
          name: "Comprar 600 moedas por R$ 6",
        }),
      );
    });
    await settle();
    expect(usePlayer.getState().player.coins).toBe(700);
    expect(usePlayer.getState().player.starterBought).toBe(true);
    // O resultado aparece no próprio sheet (e na faixa da loja); "Continuar" fecha.
    expect(within(sheet).getByRole("status")).toHaveTextContent(
      "+600 moedas! Obrigado por apoiar o WordQuest.",
    );
    fireEvent.click(within(sheet).getByRole("button", { name: "Continuar" }));
    await settle();
    // A oferta de início não aparece mais.
    fireEvent.click(screen.getByRole("button", { name: /comprar moedas/i }));
    // (o sheet que fechou pode ainda estar saindo: vale o último aberto)
    const again = screen.getAllByRole("dialog").at(-1)!;
    expect(within(again).queryByText("Oferta de início")).toBeNull();
    expect(
      within(again).getAllByRole("button", { name: /^Comprar/ }),
    ).toHaveLength(3);
  });
});

const YESTERDAY = "2000-01-01";
const home = () =>
  render(
    <MemoryRouter>
      <Wallet />
      <StarterOfferBanner />
      <CoinPacksHost />
    </MemoryRouter>,
  );

describe("Tela inicial", () => {
  it("o + das moedas abre os pacotes, com atalho para a loja", async () => {
    fakePlay();
    home();
    await settle();
    fireEvent.click(
      screen.getByRole("button", { name: "100 moedas: comprar mais" }),
    );
    const sheet = screen.getByRole("dialog", { name: "Pacotes de moedas" });
    expect(
      within(sheet).getByRole("link", { name: "Ver a loja" }),
    ).toBeTruthy();
  });
  it("sem os pacotes, o + continua levando para a loja", async () => {
    home();
    await settle();
    expect(
      screen.getByRole("link", { name: "100 moedas: abrir a loja" }),
    ).toBeTruthy();
  });
  it("a oferta de início não aparece no primeiro dia", async () => {
    fakePlay();
    usePlayer.setState({ player: player({ firstDay: today() }), ready: true });
    home();
    await settle();
    expect(
      screen.queryByRole("region", { name: "Oferta de início" }),
    ).toBeNull();
  });
  it("do segundo dia em diante aparece; comprar entrega e o banner some", async () => {
    fakePlay();
    usePlayer.setState({
      player: player({ firstDay: YESTERDAY }),
      ready: true,
    });
    home();
    await settle();
    const banner = screen.getByRole("region", { name: "Oferta de início" });
    await act(async () => {
      fireEvent.click(
        within(banner).getByRole("button", {
          name: "Comprar 600 moedas por R$ 6",
        }),
      );
    });
    await settle();
    expect(usePlayer.getState().player.coins).toBe(700);
    expect(
      within(screen.getByRole("dialog")).getByRole("status"),
    ).toHaveTextContent("+600 moedas!");
    expect(
      screen.queryByRole("region", { name: "Oferta de início" }),
    ).toBeNull();
  });
  it("o X dispensa a oferta só por hoje", async () => {
    fakePlay();
    usePlayer.setState({
      player: player({ firstDay: YESTERDAY }),
      ready: true,
    });
    home();
    await settle();
    fireEvent.click(
      screen.getByRole("button", { name: "Dispensar a oferta por hoje" }),
    );
    expect(
      screen.queryByRole("region", { name: "Oferta de início" }),
    ).toBeNull();
    expect(usePlayer.getState().player.offerHidden).toBe(today());
  });
});
