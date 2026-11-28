import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { weekOf } from "../../functions/league.js";
import { levels } from "../data/catalog";
import { LeaguePage, useLeague } from "../features/League";
import { PlayerProfilePage } from "../features/PlayerProfile";
import {
  setLeagueBackend,
  type LeagueBackend,
  type PublicProfile,
  type PublicProfileInput,
} from "../services/league";
import {
  PROFILE_GAP_MS,
  profileOf,
  resetProfileSync,
  syncProfile,
} from "../services/profile";
import { memoryBackend, setOnlineBackend } from "../services/online";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
afterEach(() => {
  cleanup();
  setLeagueBackend(undefined);
  setOnlineBackend(undefined);
  resetProfileSync();
  useLeague.setState({ status: "idle", entries: [], me: undefined });
});

const week = weekOf(Date.now());
const player = (patch: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  name: "Gil",
  tutorialDone: true,
  league: {
    week,
    xp: 120,
    sent: 120,
    seat: { tier: "prata", group: "1" },
  },
  ...patch,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

function backend(extra: Partial<LeagueBackend> = {}): LeagueBackend & {
  sent: PublicProfileInput[];
} {
  const sent: PublicProfileInput[] = [];
  return {
    sent,
    uid: async () => "me",
    join: async () => ({ week, tier: "bronze", group: "1" }),
    send: async () => {},
    group: async () => [
      { uid: "u1", name: "Priya", avatar: "latina", xp: 420, at: 1 },
      { uid: "me", name: "Gil", avatar: "jogador", xp: 120, at: 2 },
    ],
    state: async () => ({ tier: "bronze" }),
    sendProfile: async (row) => {
      sent.push(row);
    },
    ...extra,
  };
}

describe("perfil público", () => {
  it("resume o jogador: liga, XP da semana e as 3 estatísticas", () => {
    const p = player({
      frame: "ouro",
      duels: { a: "win", b: "loss", c: "win" },
      wordsFound: { x: ["CASA", "SOL"], y: ["MAR"] },
      stars: { [levels[0].id]: 3, [levels[1].id]: 1, outro: 2 },
    });
    expect(profileOf(p)).toMatchObject({
      name: "Gil",
      avatar: "jogador",
      frame: "ouro",
      tier: "prata",
      week,
      xp: 120,
      duelWins: 2,
      words: 3,
      levels: 2,
    });
  });

  it("envia uma vez, espera o intervalo para mudar e não envia sem liga", async () => {
    const b = backend();
    setLeagueBackend(b);
    let now = 1_000_000;
    let p = player();
    syncProfile(
      () => p,
      () => now,
    );
    await flush();
    await flush();
    expect(b.sent).toHaveLength(1);
    // Nada mudou: não reenvia.
    syncProfile(
      () => p,
      () => now,
    );
    await flush();
    expect(b.sent).toHaveLength(1);
    // Mudou o avatar antes do intervalo: fica para depois.
    p = player({ avatar: "panda" });
    vi.useFakeTimers();
    syncProfile(
      () => p,
      () => now,
    );
    expect(b.sent).toHaveLength(1);
    now += PROFILE_GAP_MS;
    await vi.advanceTimersByTimeAsync(PROFILE_GAP_MS);
    vi.useRealTimers();
    await flush();
    expect(b.sent.at(-1)?.avatar).toBe("panda");
    // Quem nunca entrou na liga não aparece para os outros.
    resetProfileSync();
    const fresh = backend();
    setLeagueBackend(fresh);
    syncProfile(() => player({ league: undefined, leagueTier: undefined }));
    await flush();
    expect(fresh.sent).toHaveLength(0);
  });
});

describe("liga → perfil do jogador", () => {
  const app = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/liga" element={<LeaguePage />} />
          <Route path="/jogador/:uid" element={<PlayerProfilePage />} />
          <Route path="/profile" element={<p>meu perfil</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it("tocar num jogador do ranking abre o perfil dele; o próprio vai para o Perfil", async () => {
    usePlayer.setState({ player: player(), ready: true });
    const profile: PublicProfile = {
      name: "Priya",
      avatar: "latina",
      frame: "prata",
      tier: "bronze",
      week,
      xp: 430,
      country: "IN",
      duelWins: 128,
      words: 2460,
      levels: 14,
      at: 1,
    };
    setLeagueBackend(backend({ profile: async () => profile }));
    app("/liga");
    expect(
      (
        await screen.findByRole("link", { name: "Ver o perfil de Priya" })
      ).getAttribute("href"),
    ).toBe("/jogador/u1");
    expect(screen.getByText("Você").closest("a")).toHaveAttribute(
      "href",
      "/profile",
    );
    fireEvent.click(
      screen.getByRole("link", { name: "Ver o perfil de Priya" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Perfil do jogador" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Liga Bronze")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Priya" })).toBeInTheDocument();
    expect(screen.getByText("430")).toBeInTheDocument();
    const stats = screen.getByRole("list", { name: "Estatísticas" });
    expect(stats).toHaveTextContent("Vitórias em duelos128");
    expect(stats).toHaveTextContent("Palavras encontradas2.460");
    expect(stats).toHaveTextContent("Fases da Aventura14");
    expect(screen.getByText(/Índia/)).toBeInTheDocument();
  });

  it("o perfil leva a desafiar o jogador para um duelo", async () => {
    setOnlineBackend(memoryBackend().as("me"));
    usePlayer.setState({ player: player(), ready: true });
    setLeagueBackend(backend({ profile: async () => null }));
    app("/liga");
    fireEvent.click(
      await screen.findByRole("link", { name: "Ver o perfil de Priya" }),
    );
    expect(
      await screen.findByRole("link", { name: /Desafiar para duelo/ }),
    ).toHaveAttribute("href", "/online/nova?desafio=u1&nome=Priya");
  });

  it("sem perfil gravado, mostra o que veio da liga e avisa", async () => {
    usePlayer.setState({ player: player(), ready: true });
    setLeagueBackend(backend({ profile: async () => null }));
    app("/liga");
    fireEvent.click(
      await screen.findByRole("link", { name: "Ver o perfil de Priya" }),
    );
    expect(
      await screen.findByText("Este jogador ainda não atualizou o perfil."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Priya" })).toBeInTheDocument();
    expect(screen.getByText("420")).toBeInTheDocument();
  });
});
