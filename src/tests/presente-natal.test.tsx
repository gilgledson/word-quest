import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { messageFor, SEASON_GIFT_ROUTE } from "../../functions/lib.js";
import { today } from "../data/catalog";
import { SeasonGiftFlow } from "../features/Gifts";
import { useLeague } from "../features/League";
import { CHRISTMAS_UNTIL, FRAME_PRICES } from "../game/frames";
import { claimSeasonGift, SEASON_GIFT, seasonGiftDue } from "../game/gifts";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});

afterEach(cleanup);

const base = (over: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  coins: 100,
  ...over,
});

describe("Presente de Natal do jogo (regras)", () => {
  it("vem uma vez: a guirlanda entra na coleção e o id fica marcado", () => {
    const before = CHRISTMAS_UNTIL - 1000;
    const p = base();
    expect(seasonGiftDue(p, before)).toBe(true);
    const { player, converted } = claimSeasonGift(p, before);
    expect(converted).toBe(0);
    expect(player.frames).toContain("natal-guirlanda");
    expect(player.seasonGifts).toEqual([SEASON_GIFT.id]);
    expect(seasonGiftDue(player, before)).toBe(false);
    expect(claimSeasonGift(player, before).player).toBe(player);
  });
  it("quem já comprou a guirlanda ganha o valor em moedas", () => {
    const p = base({ frames: ["natal-guirlanda"] });
    const { player, converted } = claimSeasonGift(p, CHRISTMAS_UNTIL - 1);
    expect(converted).toBe(FRAME_PRICES["natal-guirlanda"]);
    expect(player.coins).toBe(100 + FRAME_PRICES["natal-guirlanda"]);
  });
  it("depois do fim da edição de Natal, não vem mais", () => {
    expect(seasonGiftDue(base(), CHRISTMAS_UNTIL)).toBe(false);
  });
  it("aviso nos três idiomas leva à tela inicial", () => {
    for (const lang of ["pt", "en", "es", "fr"]) {
      const m = messageFor(
        { uid: "u", kind: "seasonGift", code: "natal-2026", rival: "" },
        lang,
      );
      expect(m.title).toMatch(/🎄/);
      expect(m.body.length).toBeGreaterThan(10);
    }
    expect(SEASON_GIFT_ROUTE).toBe("/");
  });
});

describe("Presente de Natal do jogo (tela inicial)", () => {
  const ready = (over: Partial<Player> = {}) =>
    usePlayer.setState({
      player: base({
        tutorialDone: true,
        reminders: false,
        loginReward: { last: today(), day: 1 } as Player["loginReward"],
        ...over,
      }),
      ready: true,
    });
  it("aparece depois da recompensa do dia e Usar agora já põe a moldura", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(CHRISTMAS_UNTIL - 86400000);
    useLeague.setState({ result: undefined });
    ready();
    render(<SeasonGiftFlow />);
    expect(
      screen.getByRole("dialog", { name: "Presente de Natal do WordQuest" }),
    ).toBeVisible();
    expect(screen.getByText("Moldura Guirlanda de Natal")).toBeInTheDocument();
    act(() =>
      fireEvent.click(screen.getByRole("button", { name: "Usar agora" })),
    );
    const { player } = usePlayer.getState();
    expect(player.frame).toBe("natal-guirlanda");
    expect(player.seasonGifts).toEqual([SEASON_GIFT.id]);
    expect(screen.queryByRole("dialog")).toBeNull();
    vi.useRealTimers();
  });
  it("não aparece enquanto a recompensa do dia não foi pega", () => {
    useLeague.setState({ result: undefined });
    ready({ loginReward: undefined });
    render(<SeasonGiftFlow />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
