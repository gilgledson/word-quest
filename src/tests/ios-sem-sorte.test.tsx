/** No iPhone não há Baú da sorte nem aposta de moedas (services/ios, chanceAllowed). */
import { Capacitor } from "@capacitor/core";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CasualSetup } from "../features/CasualSetup";
import { OnlineLobby, OnlineMatch, OnlineSetup } from "../features/OnlinePage";
import { Shop } from "../features/Shop";
import { onlinePuzzles, startOnline } from "../game/online";
import { memoryBackend, setOnlineBackend } from "../services/online";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

const puzzle = onlinePuzzles()[0];
let mem = memoryBackend();

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="loja" element={<Shop />} />
        <Route path="casual" element={<CasualSetup />} />
        <Route path="online" element={<OnlineLobby />} />
        <Route path="online/nova" element={<OnlineSetup />} />
        <Route path="online/:code" element={<OnlineMatch />} />
      </Routes>
    </MemoryRouter>,
  );

const roomOfAna = (bet: number) =>
  mem.as("ana").create({
    code: "QWE234",
    puzzleId: puzzle.id,
    grid: puzzle,
    host: { uid: "ana", name: "Ana", avatar: "panda" },
    status: "waiting",
    rev: 0,
    rules: { turnSeconds: 0, bet },
    state: startOnline(puzzle.id, "s", puzzle),
  });

describe("iPhone sem baú nem aposta", () => {
  beforeEach(() => {
    vi.spyOn(Capacitor, "getPlatform").mockReturnValue("ios");
    mem = memoryBackend();
    setOnlineBackend(mem.as("eu"));
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        name: "Gil",
        coins: 500,
        tutorialDone: true,
        tourDone: true,
        animations: false,
        sound: false,
        vibration: false,
      },
      ready: true,
    });
  });
  afterEach(() => {
    cleanup();
    setOnlineBackend(undefined);
    vi.restoreAllMocks();
  });

  it("a loja não tem o Baú da sorte, e os itens continuam", () => {
    open("/loja");
    expect(screen.queryByText(/Baú da sorte/)).toBeNull();
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("criar partida e Casual não falam em aposta", async () => {
    open("/online/nova");
    await screen.findByRole("heading", { name: "Criar partida" });
    expect(document.body.textContent).not.toMatch(/apost/i);
    fireEvent.click(
      screen.getByRole("button", { name: /Criar e chamar amigo/ }),
    );
    await screen.findByRole("heading", { name: "Chame seu amigo" });
    expect(document.body.textContent).not.toMatch(/apost/i);
    expect([...mem.rooms.values()][0].rules?.bet).toBe(0);
    cleanup();
    open("/casual");
    expect(document.body.textContent).not.toMatch(/apost/i);
  });

  it("sala com aposta: não entra pelo link nem pelo código, e não perde moedas", async () => {
    await roomOfAna(50);
    open("/online/QWE234");
    expect(await screen.findByText(/não existe no iPhone/)).toBeInTheDocument();
    cleanup();
    open("/online");
    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da partida"), {
      target: { value: "QWE234" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Entrar/ }));
    });
    expect(await screen.findByText(/não existe no iPhone/)).toBeInTheDocument();
    expect(mem.rooms.get("QWE234")!.guest).toBeUndefined();
    expect(usePlayer.getState().player.coins).toBe(500);
  });

  it("sala sem aposta continua entrando pelo link", async () => {
    await roomOfAna(0);
    open("/online/QWE234");
    expect(
      await screen.findByRole("heading", { name: "Contra Ana" }),
    ).toBeInTheDocument();
    expect(mem.rooms.get("QWE234")!.guest?.uid).toBe("eu");
  });
});
