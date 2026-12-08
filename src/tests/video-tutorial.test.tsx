import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PuzzlePage } from "../features/PuzzlePage";
import { initialPlayer, type Player } from "../services/repository";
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
beforeEach(() => {
  tracked.length = 0;
});
afterEach(() => cleanup());

function open(patch: Partial<Player> = {}) {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), ...patch },
    ready: true,
  });
  render(
    <MemoryRouter initialEntries={["/play/vila-1?vs=medio"]}>
      <Routes>
        <Route path="/play/:id" element={<PuzzlePage />} />
      </Routes>
    </MemoryRouter>,
  );
}
const offer = () => screen.queryByRole("dialog", { name: "Vídeo: como jogar" });
const names = () => tracked.map((t) => t.name);

describe("vídeo da Lia antes da 1ª partida", () => {
  it("oferece assistir ou pular antes da jogada guiada", () => {
    open();
    expect(offer()).not.toBeNull();
    expect(screen.getByRole("button", { name: /Assistir vídeo/ })).toBeTruthy();
    expect(names()).toContain("tutorial_video_offer");
  });

  it("pular grava a escolha e devolve a jogada guiada", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Pular, quero jogar" }));
    expect(offer()).toBeNull();
    expect(usePlayer.getState().player.tipsSeen).toContain("video");
    expect(names()).toContain("tutorial_video_skip_offer");
    expect(screen.queryByRole("region", { name: "Tutorial" })).not.toBeNull();
  });

  it("assistir abre o player com o vídeo e o Pular", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Assistir vídeo/ }));
    const video = document.querySelector<HTMLVideoElement>(
      ".tutorial-video video",
    );
    expect(video?.getAttribute("src")).toMatch(/como-jogar-pt-v\d+\.mp4$/);
    expect(names()).toContain("tutorial_video_start");
    fireEvent.click(screen.getByRole("button", { name: "Pular vídeo" }));
    expect(offer()).toBeNull();
    expect(names()).toContain("tutorial_video_skip_playing");
    expect(usePlayer.getState().player.tipsSeen).toContain("video");
  });

  it("vídeo terminado também conta e fecha", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Assistir vídeo/ }));
    fireEvent.ended(document.querySelector(".tutorial-video video")!);
    expect(offer()).toBeNull();
    expect(names()).toContain("tutorial_video_complete");
  });

  it("não volta para quem já escolheu nem fora do tutorial", () => {
    open({ tipsSeen: ["video"] });
    expect(offer()).toBeNull();
    cleanup();
    open({ tutorialDone: true });
    expect(offer()).toBeNull();
  });
});
