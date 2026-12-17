import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHALLENGES_PER_DAY,
  challengeIndex,
  messageFor,
  noticesFor,
} from "../../functions/lib.js";
import { InboxWatcher, liveChallenges } from "../features/inbox";
import { NotificationsButton } from "../features/Notifications";
import { OnlineMatch, OnlineSetup } from "../features/OnlinePage";
import { wagerResult } from "../features/onlineCleanup";
import {
  DEFAULT_BOARD,
  ROOM_DECLINED,
  ROOM_EXPIRE_MS,
  boardPuzzles,
  startOnline,
  wonByForfeitOf,
  type OnlineRoom,
} from "../game/online";
import { memoryBackend, setOnlineBackend } from "../services/online";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});

const puzzle = boardPuzzles(DEFAULT_BOARD)[0];
const challenge = (over: Partial<OnlineRoom> = {}): OnlineRoom => ({
  code: "DES234",
  puzzleId: puzzle.id,
  host: { uid: "gil", name: "Gil", avatar: "jogador" },
  invite: { uid: "priya", name: "Priya" },
  status: "waiting",
  rev: 0,
  createdAt: Date.now(),
  state: startOnline(puzzle.id, "semente"),
  ...over,
});

/** A sala como a Function recebe (objeto solto do banco). */
type Raw = Parameters<typeof noticesFor>[1];
const raw = (r: OnlineRoom | Record<string, unknown>) => r as unknown as Raw;

describe("desafio direto (Cloud Functions)", () => {
  it("sala com convite avisa o convidado e entra na lista de desafios dele", () => {
    const room = challenge({ createdAt: 5 });
    expect(noticesFor(null, raw(room))).toEqual([
      { uid: "priya", kind: "challenge", code: "DES234", rival: "Gil" },
    ]);
    expect(challengeIndex(null, raw(room))).toEqual({
      add: {
        uid: "priya",
        code: "DES234",
        entry: { from: "gil", name: "Gil", avatar: "jogador", at: 5 },
      },
    });
    // Sala sem convite (código para um amigo) não avisa ninguém.
    expect(noticesFor(null, raw(challenge({ invite: undefined })))).toEqual([]);
    expect(challengeIndex(null, raw(challenge({ invite: undefined })))).toEqual(
      {},
    );
    expect(
      messageFor(
        { uid: "priya", kind: "challenge", code: "x", rival: "Gil" },
        "pt",
      ).title,
    ).toBe("Gil te desafiou para um duelo!");
    expect(CHALLENGES_PER_DAY).toBe(10);
  });

  it("recusar avisa quem desafiou; aceitar ou recusar tira da lista", () => {
    const room = challenge();
    const declined = {
      ...room,
      status: "abandoned",
      endedBy: ROOM_DECLINED,
    };
    expect(noticesFor(raw(room), raw(declined))).toEqual([
      { uid: "gil", kind: "declined", code: "DES234", rival: "Priya" },
    ]);
    expect(challengeIndex(raw(room), raw(declined))).toEqual({
      remove: { uid: "priya", code: "DES234" },
    });
    const accepted = {
      ...room,
      status: "playing",
      guest: { uid: "priya", name: "Priya", avatar: "latina" },
    };
    expect(challengeIndex(raw(room), raw(accepted))).toEqual({
      remove: { uid: "priya", code: "DES234" },
    });
    expect(
      messageFor(
        { uid: "gil", kind: "declined", code: "x", rival: "Priya" },
        "es",
      ).title,
    ).toBe("Reto rechazado");
  });
});

describe("desafio direto (servidor em memória)", () => {
  it("só o convidado entra; recusar encerra sem vencedor e a aposta volta", async () => {
    const mem = memoryBackend();
    await mem.as("gil").create(challenge());
    const seen: string[][] = [];
    mem.as("priya").challenges!("priya", (l) =>
      seen.push(l.map((c) => c.code)),
    );
    await Promise.resolve();
    expect(seen.at(-1)).toEqual(["DES234"]);
    expect(
      await mem.as("ze").join("DES234", { uid: "ze", name: "Zé", avatar: "" }),
    ).toEqual({ ok: false, reason: "invite" });
    await mem.as("priya").decline!("DES234");
    const room = mem.rooms.get("DES234")!;
    expect(room.status).toBe("abandoned");
    expect(room.endedBy).toBe(ROOM_DECLINED);
    expect(seen.at(-1)).toEqual([]);
    expect(wonByForfeitOf(room, "gil")).toBe(false);
    expect(wagerResult(room, "gil")).toBe("draw");
  });

  it("aceitar entra na sala e o desafio sai da lista", async () => {
    const mem = memoryBackend();
    await mem.as("gil").create(challenge());
    const joined = await mem
      .as("priya")
      .join("DES234", { uid: "priya", name: "Priya", avatar: "latina" });
    expect(joined.ok && joined.room.status).toBe("playing");
    const seen: number[] = [];
    mem.as("priya").challenges!("priya", (l) => seen.push(l.length));
    await Promise.resolve();
    expect(seen.at(-1)).toBe(0);
  });

  it("desafio de mais de 48 h não aparece", () => {
    const now = 10 * ROOM_EXPIRE_MS;
    const c = { code: "A", from: "g", name: "Gil", avatar: "jogador" };
    expect(
      liveChallenges(
        [
          { ...c, code: "velho", at: now - ROOM_EXPIRE_MS - 1 },
          { ...c, code: "novo", at: now - 10 },
          { ...c, code: "meio", at: now - 1000 },
        ],
        now,
      ).map((x) => x.code),
    ).toEqual(["novo", "meio"]);
  });
});

describe("desafio direto (telas)", () => {
  let mem: ReturnType<typeof memoryBackend>;
  beforeEach(() => {
    mem = memoryBackend();
    vi.spyOn(Math, "random").mockReturnValue(0);
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        name: "Gil",
        tutorialDone: true,
        tourDone: true,
        animations: false,
        sound: false,
        vibration: false,
        leagueTier: "bronze",
      },
      ready: true,
    });
  });
  afterEach(() => {
    cleanup();
    setOnlineBackend(undefined);
    vi.restoreAllMocks();
  });
  const open = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/"
            element={
              <>
                <InboxWatcher />
                <NotificationsButton />
              </>
            }
          />
          <Route path="online/nova" element={<OnlineSetup />} />
          <Route path="online/:code" element={<OnlineMatch />} />
        </Routes>
      </MemoryRouter>,
    );

  it("desafiar pelo perfil cria a sala só para o convidado e espera ele aceitar", async () => {
    setOnlineBackend(mem.as("gil"));
    open("/online/nova?desafio=priya&nome=Priya");
    expect(await screen.findByText("Priya")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Enviar desafio/ }));
    expect(
      await screen.findByRole("heading", { name: "Esperando Priya aceitar" }),
    ).toBeInTheDocument();
    const room = [...mem.rooms.values()][0];
    expect(room.invite).toEqual({ uid: "priya", name: "Priya" });
    // Sem código para compartilhar: quem recebe é avisado.
    expect(
      screen.queryByRole("button", { name: /Compartilhar/ }),
    ).not.toBeInTheDocument();
  });

  it("o convidado vê o desafio no sino e pode recusar; quem desafiou vê o aviso", async () => {
    await mem.as("gil").create(challenge());
    setOnlineBackend(mem.as("priya"));
    open("/");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Notificações: 1 novidade",
      }),
    );
    expect(
      await screen.findByLabelText("Gil te desafiou para um duelo"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Aceitar o desafio de Gil" }),
    ).toHaveAttribute("href", "/online/DES234");
    fireEvent.click(
      screen.getByRole("button", { name: "Recusar o desafio de Gil" }),
    );
    await vi.waitFor(() =>
      expect(
        screen.queryByLabelText("Gil te desafiou para um duelo"),
      ).not.toBeInTheDocument(),
    );
    expect(mem.rooms.get("DES234")!.endedBy).toBe(ROOM_DECLINED);
    cleanup();
    setOnlineBackend(mem.as("gil"));
    open("/online/DES234");
    expect(
      await screen.findByText("Priya recusou o desafio desta vez."),
    ).toBeInTheDocument();
  });

  it("outro jogador que abre o código do desafio não entra", async () => {
    await mem.as("gil").create(challenge());
    setOnlineBackend(mem.as("ze"));
    open("/online/DES234");
    expect(
      await screen.findByText("Esse desafio é para outro jogador."),
    ).toBeInTheDocument();
  });
});
