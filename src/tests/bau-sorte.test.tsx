import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Shop } from "../features/Shop";
import { ALL_PREMIUM_AVATARS } from "../game/avatars";
import { BOARD_IDS } from "../game/boards";
import { FRAME_IDS } from "../game/frames";
import { LUCKY_CHEST, luckyPool, openLuckyChest } from "../game/luckyChest";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const IN_SEASON = new Date(2026, 11, 7).getTime();
const AFTER_SEASON = new Date(2027, 1, 1).getTime();
const player = (over: Partial<Player> = {}): Player => ({
  ...initialPlayer,
  coins: 500,
  ...over,
});

describe("regra do Baú da sorte", () => {
  it("custa 150 e sorteia entre avatares, molduras e tabuleiros que faltam", () => {
    expect(LUCKY_CHEST.price).toBe(150);
    const all = luckyPool(player(), IN_SEASON);
    expect(all).toHaveLength(
      ALL_PREMIUM_AVATARS.length + FRAME_IDS.length + BOARD_IDS.length,
    );
    const owned = player({
      avatars: ["viking"],
      frames: ["bronze"],
      boards: ["reino"],
    });
    const pool = luckyPool(owned, IN_SEASON).map((x) => x.item);
    expect(pool).not.toContain("viking");
    expect(pool).not.toContain("bronze");
    expect(pool).not.toContain("reino");
  });
  it("os de Natal só saem enquanto estão à venda", () => {
    const items = luckyPool(player(), AFTER_SEASON).map((x) => x.item);
    expect(items).not.toContain("papainoel");
    expect(items).not.toContain("natal-guirlanda");
    expect(items).toContain("viking");
  });
  it("abrir tira 150 e põe o prêmio na coleção sem trocar o que está em uso", () => {
    const p0 = player({ avatar: "explorador" });
    const { player: p, prize } = openLuckyChest(p0, 0, IN_SEASON);
    expect(prize).toEqual({ kind: "avatar", item: ALL_PREMIUM_AVATARS[0].id });
    expect(p.coins).toBe(350);
    expect(p.avatars).toContain(ALL_PREMIUM_AVATARS[0].id);
    expect(p.avatar).toBe(p0.avatar);
    const last = openLuckyChest(p0, 0.9999, IN_SEASON).prize!;
    expect(last.kind).toBe("board");
    expect(openLuckyChest(p0, 0.9999, IN_SEASON).player.boards).toContain(
      last.item,
    );
  });
  it("sem moedas ou já com tudo, nada muda", () => {
    const poor = player({ coins: 149 });
    expect(openLuckyChest(poor, 0.5, IN_SEASON)).toEqual({
      player: poor,
      prize: null,
    });
    const rich = player({
      coins: 9999,
      avatars: ALL_PREMIUM_AVATARS.map((a) => a.id),
      frames: [...FRAME_IDS],
      boards: [...BOARD_IDS],
    });
    expect(luckyPool(rich, IN_SEASON)).toEqual([]);
    expect(openLuckyChest(rich, 0.5, IN_SEASON).prize).toBeNull();
  });
});

describe("Baú da sorte na loja", () => {
  const renderShop = (p: Player) => {
    usePlayer.setState({ player: p, ready: true });
    render(
      <MemoryRouter initialEntries={["/loja"]}>
        <Shop />
      </MemoryRouter>,
    );
  };
  const coins = () => usePlayer.getState().player.coins;
  it("abre, mostra o prêmio e 'Usar agora' passa a usar", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    renderShop(player());
    act(() => {
      fireEvent.click(
        screen.getByRole("button", {
          name: "Abrir o Baú da sorte por 150 moedas",
        }),
      );
    });
    expect(coins()).toBe(350);
    const dialog = screen.getByRole("dialog", { name: "Você ganhou!" });
    expect(dialog).toHaveTextContent("Avatar");
    const id = ALL_PREMIUM_AVATARS[0].id;
    expect(usePlayer.getState().player.avatars).toContain(id);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Usar agora" }));
    });
    expect(usePlayer.getState().player.avatar).toBe(id);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("sem 150 moedas o botão fica desligado", () => {
    renderShop(player({ coins: 100 }));
    expect(
      screen.getByRole("button", {
        name: "Abrir o Baú da sorte por 150 moedas",
      }),
    ).toBeDisabled();
  });
});
