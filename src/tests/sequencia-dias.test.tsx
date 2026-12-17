import {
  act,
  render,
  screen,
  fireEvent,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  celebrationDue,
  countPlay,
  markSeen,
  mergeStreak,
  milestoneAt,
  nextMilestone,
  streakOf,
  weekOf,
  type StreakState,
} from "../game/streak";
import { mergeCloud, parseCloud, toCloud } from "../game/cloudSave";
import { reminderPlan } from "../services/reminders";
import { closeStreak, StreakButton, StreakHost } from "../features/Streak";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import { today } from "../data/catalog";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
afterEach(() => {
  cleanup();
  closeStreak();
});

const D = "2026-12-10";
const dayBefore = (n: number) => {
  const d = new Date(`${D}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
const play = (s: StreakState | undefined, date = D, coins = 0) =>
  countPlay({ coins, streak: s }, date);

describe("regra da sequência de dias", () => {
  it("começa em 1 e jogar de novo no mesmo dia não muda nada", () => {
    const a = play(undefined);
    expect(a.player.streak).toEqual({ last: D, count: 1, best: 1 });
    expect(a.event).toMatchObject({ kind: "extended", count: 1 });
    const b = countPlay(a.player, D);
    expect(b.event.kind).toBe("same");
    expect(b.player).toBe(a.player);
  });

  it("soma um dia quando ontem contou e zera quando pulou um dia", () => {
    const s = { last: dayBefore(1), count: 4, best: 6 };
    expect(play(s).player.streak).toMatchObject({ count: 5, best: 6 });
    const gone = play({ last: dayBefore(2), count: 4, best: 6 });
    expect(gone.player.streak).toMatchObject({ count: 1, best: 6 });
    expect(gone.event).toMatchObject({ lost: 4, freezeUsed: false });
  });

  it("o protetor cobre um dia perdido sozinho (e só um)", () => {
    const s = { last: dayBefore(2), count: 9, best: 9, freezes: 1 };
    expect(streakOf(s, D)).toMatchObject({ count: 9, alive: true });
    const r = play(s);
    expect(r.player.streak).toMatchObject({ count: 10, saved: D });
    expect(r.player.streak?.freezes).toBeUndefined();
    expect(r.event).toMatchObject({ freezeUsed: true });
    // Dois dias sem jogar: nem o protetor salva.
    const two = { last: dayBefore(3), count: 9, best: 9, freezes: 2 };
    expect(streakOf(two, D).count).toBe(0);
    expect(play(two).player.streak).toMatchObject({ count: 1, freezes: 2 });
  });

  it("marcos pagam moedas e alguns dão protetor (até 2 guardados)", () => {
    expect(milestoneAt(3)).toEqual({ days: 3, coins: 50 });
    expect(milestoneAt(4)).toBeUndefined();
    expect(milestoneAt(150)).toEqual({ days: 150, coins: 1000 });
    expect(nextMilestone(3).days).toBe(7);
    const r = play({ last: dayBefore(1), count: 2, best: 2 }, D, 100);
    expect(r.player.coins).toBe(150);
    expect(r.event).toMatchObject({ milestone: { days: 3, coins: 50 } });
    const seven = play({ last: dayBefore(1), count: 6, best: 6, freezes: 2 });
    expect(seven.player.streak?.freezes).toBe(2);
    expect(seven.player.coins).toBe(150);
  });

  it("comemora uma vez por dia novo", () => {
    const s = play(undefined).player;
    expect(celebrationDue(s.streak, D)).toBe(true);
    const seen = markSeen(s);
    expect(celebrationDue(seen.streak, D)).toBe(false);
    const next = countPlay(seen, "2026-12-11").player;
    expect(celebrationDue(next.streak, "2026-12-11")).toBe(true);
  });

  it("a semana marca os dias da sequência atual", () => {
    const week = weekOf({ last: D, count: 3, best: 3 }, D);
    expect(week.map((d) => d.done)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
    expect(week[6]).toMatchObject({ date: D, today: true });
    // Hoje ainda não contou: os dias até ontem continuam marcados.
    const pending = weekOf({ last: dayBefore(1), count: 2, best: 2 }, D);
    expect(pending.map((d) => d.done).slice(4)).toEqual([true, true, false]);
  });

  it("dois aparelhos: vale a sequência mais recente e o maior recorde", () => {
    const a = { last: dayBefore(1), count: 5, best: 5 };
    const b = { last: dayBefore(3), count: 2, best: 12, freezes: 1 };
    expect(mergeStreak(a, b)).toEqual({
      last: dayBefore(1),
      count: 5,
      best: 12,
      freezes: 1,
    });
    expect(mergeStreak(undefined, b)).toBe(b);
    const local: Player = { ...initialPlayer, streak: b };
    const cloud = parseCloud(
      JSON.stringify(toCloud({ ...initialPlayer, streak: a })),
    )!;
    expect(cloud.streak).toEqual(a);
    expect(mergeCloud(local, cloud).streak).toMatchObject({
      count: 5,
      best: 12,
    });
  });
});

describe("lembrete com a sequência", () => {
  const base = { reminders: true, daily: [] as string[] };
  it("lembra de manter a sequência só se hoje ainda não contou", () => {
    const morning = new Date(2026, 10, 18, 9, 0);
    const todo = reminderPlan(
      { ...base, streak: 4, streakDone: false },
      "2026-11-18",
      morning,
    );
    expect(todo[0].body).toContain("sequência de 4 dias");
    const done = reminderPlan(
      { ...base, streak: 4, streakDone: true },
      "2026-11-18",
      morning,
    );
    expect(done[0].body).not.toContain("sequência");
  });
});

describe("tela da sequência", () => {
  const renderAt = (player: Partial<Player>, path = "/") => {
    usePlayer.setState({
      ready: true,
      player: { ...initialPlayer, tutorialDone: true, ...player },
    });
    return render(
      <MemoryRouter initialEntries={[path]}>
        <StreakButton />
        <StreakHost />
      </MemoryRouter>,
    );
  };

  it("o 🔥 do topo mostra os dias e abre a janela", () => {
    renderAt({ streak: { last: today(), count: 3, best: 3, seen: 3 } });
    const pill = screen.getByRole("button", { name: /Sequência: 3 dias/ });
    expect(pill.className).toContain("lit");
    fireEvent.click(pill);
    expect(
      screen.getByRole("dialog", { name: "Sequência de dias" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Faltam 4 dias para ganhar \+150 moedas/),
    ).toBeTruthy();
  });

  it("comemora sozinha depois da partida do dia, com o marco", async () => {
    renderAt({ streak: { last: today(), count: 3, best: 3, seen: 2 } });
    expect(
      await screen.findByRole("heading", { name: "3 dias seguidos!" }),
    ).toBeTruthy();
    expect(screen.getByText(/Marco de 3 dias: \+50 moedas!/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(usePlayer.getState().player.streak?.seen).toBe(3);
  });

  it("espera outra janela sair antes de comemorar", () => {
    vi.useFakeTimers();
    try {
      const other = document.createElement("div");
      other.setAttribute("aria-modal", "true");
      document.body.appendChild(other);
      renderAt({ streak: { last: today(), count: 2, best: 2, seen: 1 } });
      act(() => void vi.advanceTimersByTime(2000));
      expect(
        screen.queryByRole("heading", { name: "2 dias seguidos!" }),
      ).toBeNull();
      other.remove();
      act(() => void vi.advanceTimersByTime(600));
      expect(
        screen.getByRole("heading", { name: "2 dias seguidos!" }),
      ).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("não comemora no meio da partida", () => {
    renderAt(
      { streak: { last: today(), count: 2, best: 2, seen: 1 } },
      "/play/aventura-1",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("antes do tutorial não mostra o 🔥", () => {
    renderAt({ tutorialDone: false });
    expect(screen.queryByRole("button", { name: /Sequência/ })).toBeNull();
  });
});
