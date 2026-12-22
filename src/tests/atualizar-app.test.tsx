import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ version: undefined as string | undefined }));
vi.mock("../services/nativeVersion", () => ({
  nativeVersion: () => Promise.resolve(native.version),
}));
const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});

import {
  claimUpdateReward,
  isOldNative,
  noteNative,
  UPDATE_REWARD,
  updateRewardDue,
  versionLess,
} from "../game/updateReward";
import {
  resetUpdateNudge,
  UpdateCard,
  UpdateRewardFlow,
} from "../features/UpdateNudge";
import { today } from "../data/catalog";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

const veteran = (extra: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  tutorialDone: true,
  coins: 200,
  loginReward: { last: today(), day: 1 },
  ...extra,
});

describe("regra do prêmio por atualizar", () => {
  it("compara versões da loja pelos números", () => {
    expect(versionLess("6.9", "7.3")).toBe(true);
    expect(versionLess("7.2", "7.3")).toBe(true);
    expect(versionLess("7.3", "7.3")).toBe(false);
    expect(versionLess("7.10", "7.3")).toBe(false);
    expect(isOldNative("5.3")).toBe(true);
    expect(isOldNative("7.4")).toBe(false);
    expect(isOldNative(undefined)).toBe(false);
  });

  it("anota a versão antiga e dá 100 moedas uma vez só, ao abrir na nova", () => {
    const p = veteran();
    expect(noteNative(p, "7.4")).toBe(p);
    const old = noteNative(p, "6.9");
    expect(old.oldNative).toBe("6.9");
    expect(noteNative(old, "6.9")).toBe(old);
    expect(updateRewardDue(old, "6.9")).toBe(false);
    expect(updateRewardDue(old, "7.4")).toBe(true);
    // Quem nunca foi visto numa versão antiga não ganha.
    expect(updateRewardDue(p, "7.4")).toBe(false);
    const got = claimUpdateReward(old);
    expect(got.coins).toBe(200 + UPDATE_REWARD.coins);
    expect(updateRewardDue(got, "7.4")).toBe(false);
    expect(claimUpdateReward(got).coins).toBe(got.coins);
  });
});

describe("convite e prêmio na tela inicial", () => {
  beforeEach(() => {
    tracked.length = 0;
    resetUpdateNudge();
  });
  afterEach(cleanup);

  it("versão antiga: mostra o convite, anota a versão e abre a Play Store", async () => {
    native.version = "6.9";
    usePlayer.setState({ player: veteran(), ready: true });
    const open = vi.fn();
    render(<UpdateCard open={open} />);
    expect(
      await screen.findByText("Atualize na Play Store e ganhe 100 moedas"),
    ).toBeVisible();
    // A versão é anotada num efeito depois da pintura: no CI isso pode vir um instante depois do texto.
    await waitFor(() =>
      expect(usePlayer.getState().player.oldNative).toBe("6.9"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    expect(open).toHaveBeenCalledWith(
      "market://details?id=br.com.wordquest.game",
    );
    expect(tracked.map((e) => e.name)).toEqual([
      "update_nudge_shown",
      "update_nudge_tap",
    ]);
  });

  it("versão nova ou navegador: sem convite", async () => {
    for (const v of ["7.4", undefined]) {
      native.version = v;
      usePlayer.setState({ player: veteran(), ready: true });
      const { container } = render(<UpdateCard />);
      await act(() => Promise.resolve());
      expect(container).toBeEmptyDOMElement();
      expect(usePlayer.getState().player.oldNative).toBeUndefined();
      cleanup();
    }
  });

  it("quem veio da versão antiga ganha as moedas ao abrir na nova", async () => {
    native.version = "7.4";
    usePlayer.setState({ player: veteran({ oldNative: "6.9" }), ready: true });
    render(<UpdateRewardFlow />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Pegar +100 moedas" }),
    );
    const p = usePlayer.getState().player;
    expect(p.coins).toBe(300);
    expect(p.updateRewarded).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tracked).toContainEqual({
      name: "update_reward_claimed",
      params: { from: "6.9", to: "7.4", coins: 100 },
    });
  });

  it("espera a recompensa diária do dia antes de abrir", async () => {
    native.version = "7.4";
    usePlayer.setState({
      player: veteran({ oldNative: "6.9", loginReward: undefined }),
      ready: true,
    });
    render(<UpdateRewardFlow />);
    await act(() => Promise.resolve());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
