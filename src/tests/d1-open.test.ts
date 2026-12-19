import { beforeEach, describe, expect, it, vi } from "vitest";
import { d1OpenExpired, d1OpenParams, reached } from "../game/funnel";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});
import { checkD1Open } from "../services/d1Open";
import { repository } from "../services/repository";

const set = (patch: object) =>
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), ...patch },
    ready: true,
  });

beforeEach(() => {
  tracked.length = 0;
});

describe("d1_open: abriu o app no dia seguinte ao da instalação", () => {
  it("só no dia 1, com o que o jogador fez no dia da instalação", () => {
    const p = { firstOpenDay: "2026-12-17", milestones: ["first_move"] };
    expect(d1OpenParams(p, "2026-12-17")).toBeNull();
    expect(d1OpenParams(p, "2026-12-18")).toEqual({
      played_first_day: true,
      first_duel_done: false,
    });
    expect(d1OpenParams(p, "2026-12-19")).toBeNull();
    expect(d1OpenExpired(p, "2026-12-19")).toBe(true);
    expect(d1OpenExpired(p, "2026-12-18")).toBe(false);
  });

  it("sem dia de instalação (jogador antigo) ou progresso restaurado de antes, não mede", () => {
    expect(d1OpenParams({}, "2026-12-18")).toBeNull();
    expect(
      d1OpenParams(
        { firstOpenDay: "2026-12-17", firstDuelDay: "2026-12-01" },
        "2026-12-18",
      ),
    ).toBeNull();
  });

  it("checkD1Open manda o evento uma vez e anota o marco", () => {
    set({ firstOpenDay: "2026-12-17" });
    checkD1Open("2026-12-18");
    checkD1Open("2026-12-18");
    expect(tracked.filter((e) => e.name === "d1_open")).toHaveLength(1);
    expect(reached(usePlayer.getState().player, "d1_open")).toBe(true);
  });

  it("quem pulou o dia 1 fica marcado sem evento", () => {
    set({ firstOpenDay: "2026-12-17" });
    checkD1Open("2026-12-20");
    expect(tracked).toEqual([]);
    expect(reached(usePlayer.getState().player, "d1_open")).toBe(true);
  });

  it("o hydrate anota o dia da instalação só para quem abre pela primeira vez", async () => {
    vi.mocked(repository.load).mockResolvedValueOnce(undefined);
    await usePlayer.getState().hydrate();
    expect(usePlayer.getState().player.firstOpenDay).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    vi.mocked(repository.load).mockResolvedValueOnce({
      ...structuredClone(initialPlayer),
    });
    await usePlayer.getState().hydrate();
    expect(usePlayer.getState().player.firstOpenDay).toBeUndefined();
  });
});
