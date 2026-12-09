import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Profile } from "../features/pages";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

const track = vi.fn();
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return { ...mod, track: (...a: unknown[]) => track(...a) };
});
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
afterEach(() => {
  cleanup();
  track.mockClear();
});

describe("Ajustes da assistência automática", () => {
  it("vêm ligados por padrão, gravam a escolha e medem a mudança", () => {
    usePlayer.setState({ player: structuredClone(initialPlayer), ready: true });
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Ajustes" }));
    const auto = screen.getByRole("checkbox", {
      name: /Sugestões automáticas/,
    });
    const motion = screen.getByRole("checkbox", {
      name: /Animações de ajuda/,
    });
    expect(auto).toBeChecked();
    expect(motion).toBeChecked();
    fireEvent.click(auto);
    fireEvent.click(motion);
    const p = usePlayer.getState().player;
    expect(p.assistAuto).toBe(false);
    expect(p.assistMotion).toBe(false);
    expect(
      track.mock.calls.filter((c) => c[0] === "assist_setting_changed"),
    ).toEqual([
      ["assist_setting_changed", { setting: "auto", on: false }],
      ["assist_setting_changed", { setting: "motion", on: false }],
    ]);
  });
});
