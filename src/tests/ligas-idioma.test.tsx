import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  groupName,
  leagueLangOf,
  nextSeat,
  openKey,
  weekOf,
} from "../../functions/league.js";
import { PlayerProfilePage } from "../features/PlayerProfile";
import { OnlineSetup } from "../features/OnlinePage";
import { setLeagueBackend, type PublicProfile } from "../services/league";
import { memoryBackend, setOnlineBackend } from "../services/online";
import { profileOf } from "../services/profile";
import { initialPlayer } from "../services/repository";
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
});

const week = weekOf(Date.now());
const spanish: PublicProfile = {
  name: "Sofía",
  avatar: "latina",
  tier: "bronze",
  week,
  xp: 200,
  lang: "es",
  duelWins: 3,
  words: 50,
  levels: 2,
  at: 1,
};
const league = (profile: PublicProfile | null) =>
  setLeagueBackend({
    uid: async () => "me",
    join: async () => ({ week, tier: "bronze", group: "1" }),
    send: async () => {},
    group: async () => [],
    state: async () => ({ tier: "bronze" }),
    profile: async () => profile,
  });

describe("ligas separadas por idioma", () => {
  it("cada idioma tem os seus grupos; o português continua com os nomes de antes", () => {
    expect(groupName("pt", 3)).toBe("3");
    expect(groupName("es", 1)).toBe("es-1");
    expect(groupName("en", 2)).toBe("en-2");
    expect(groupName("xx", 1)).toBe("1");
    expect(openKey("bronze", "pt")).toBe("bronze");
    expect(openKey("prata", "es")).toBe("prata-es");
    expect(leagueLangOf(undefined)).toBe("pt");
    // O contador de cada idioma começa do zero: o 1º espanhol abre o grupo es-1.
    expect(groupName("es", nextSeat(undefined).group)).toBe("es-1");
  });

  it("o perfil público leva o idioma do jogador", () => {
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        name: "Gil",
        leagueTier: "bronze",
      },
      ready: true,
    });
    expect(profileOf(usePlayer.getState().player).lang).toBe("pt");
  });

  it("no perfil de quem joga em outro idioma não há Desafiar, só o aviso", async () => {
    setOnlineBackend(memoryBackend().as("me"));
    league(spanish);
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        name: "Gil",
        leagueTier: "bronze",
      },
      ready: true,
    });
    render(
      <MemoryRouter initialEntries={["/jogador/sofia"]}>
        <Routes>
          <Route path="/jogador/:uid" element={<PlayerProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(
        "Sofía joga em espanhol. Só dá para desafiar jogadores do mesmo idioma.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Desafiar para duelo/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Adicionar amigo/ }),
    ).toBeInTheDocument();
  });

  it("o desafio para outro idioma não pode ser criado nem pelo link", async () => {
    setOnlineBackend(memoryBackend().as("me"));
    league(spanish);
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        name: "Gil",
        leagueTier: "bronze",
      },
      ready: true,
    });
    render(
      <MemoryRouter initialEntries={["/online/nova?desafio=sofia&nome=Sofía"]}>
        <Routes>
          <Route path="/online/nova" element={<OnlineSetup />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(
        "Sofía joga em espanhol: o desafio só vale entre jogadores do mesmo idioma.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Enviar desafio/ }),
    ).toBeDisabled();
  });
});
