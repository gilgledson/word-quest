import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GIFTS_ROUTE,
  GIFT_NOTICES_PER_DAY,
  messageFor,
} from "../../functions/lib.js";
import { InboxWatcher, useInbox } from "../features/inbox";
import { NotificationsButton } from "../features/Notifications";
import { PlayerProfilePage } from "../features/PlayerProfile";
import { usePlayGamesStatus } from "../features/PlayGamesCard";
import { Profile } from "../features/pages";
import {
  giftPrice,
  isValidGift,
  openGift,
  payGift,
  type GiftContent,
} from "../game/gifts";
import { setLeagueBackend } from "../services/league";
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

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("presentes (regras)", () => {
  const coins: GiftContent = { kind: "coins", amount: 100, msg: 1 };
  const frame: GiftContent = { kind: "frame", item: "lava", msg: 0 };
  it("só passa presente válido (tipo, item, quantia e frase conhecidos)", () => {
    expect(isValidGift(coins)).toBe(true);
    expect(isValidGift(frame)).toBe(true);
    expect(isValidGift({ kind: "avatar", item: "viking", msg: 3 })).toBe(true);
    expect(isValidGift({ kind: "board", item: "reino", msg: 2 })).toBe(true);
    expect(isValidGift({ kind: "coins", amount: 99999, msg: 0 })).toBe(false);
    // Avatar gratuito não é presente (todo mundo já tem).
    expect(isValidGift({ kind: "avatar", item: "panda", msg: 0 })).toBe(false);
    expect(isValidGift({ kind: "frame", item: "nada", msg: 0 })).toBe(false);
    expect(isValidGift({ kind: "coins", amount: 100, msg: 9 })).toBe(false);
    expect(isValidGift(null)).toBe(false);
  });
  it("custa o mesmo que na loja e só sai com moedas suficientes", () => {
    expect(giftPrice(coins)).toBe(100);
    expect(giftPrice(frame)).toBe(400);
    expect(giftPrice({ kind: "board", item: "reino", msg: 0 })).toBe(800);
    expect(payGift({ coins: 150 }, coins).coins).toBe(50);
    expect(payGift({ coins: 50 }, coins).coins).toBe(50);
  });
  it("item novo entra na coleção sem trocar o que está em uso; repetido vira moedas", () => {
    const p = { coins: 10, frames: ["bronze"], frame: "bronze" };
    const first = openGift(p, frame);
    expect(first.player.frames).toEqual(["bronze", "lava"]);
    expect(first.player.frame).toBe("bronze");
    expect(first.converted).toBe(0);
    const again = openGift(first.player, frame);
    expect(again.player.coins).toBe(410);
    expect(again.converted).toBe(400);
    expect(openGift(p, coins).player.coins).toBe(110);
  });
});

describe("presentes (servidor)", () => {
  it("aviso nos três idiomas, leva à aba Amigos e tem limite por dia", () => {
    const n = { uid: "x", kind: "gift" as const, code: "p", rival: "Bia" };
    expect(messageFor(n, "pt").title).toBe("Bia te mandou um presente! 🎁");
    expect(messageFor(n, "en").title).toBe("Bia sent you a gift! 🎁");
    expect(messageFor(n, "es").title).toBe("¡Bia te envió un regalo! 🎁");
    expect(GIFTS_ROUTE).toBe("/profile?aba=amigos");
    expect(GIFT_NOTICES_PER_DAY).toBe(30);
  });
  it("a regra do banco deixa enviar a qualquer jogador com perfil e só o dono abrir", () => {
    const rules = JSON.parse(readFileSync("database.rules.json", "utf8"));
    const gift = rules.rules.gifts.$to.$id;
    expect(gift[".write"]).toContain("root.child('profiles/' + $to).exists()");
    expect(gift[".write"]).not.toContain("friends/");
    expect(gift[".write"]).toContain("auth.uid === $to && !newData.exists()");
    expect(gift.amount[".validate"]).toContain("newData.val() === 500");
  });
  it("no servidor em memória: vale para quem não é amigo, nunca para si, e abre uma vez", async () => {
    const mem = memoryBackend();
    const me = { name: "Gil", avatar: "jogador" };
    await expect(
      mem.as("gil").sendGift!("gil", { kind: "coins", amount: 50, msg: 0 }, me),
    ).rejects.toThrow();
    await mem.as("gil").sendGift!(
      "bia",
      { kind: "coins", amount: 50, msg: 0 },
      me,
    );
    const [gift] = [...mem.gifts.get("bia")!.values()];
    expect(gift).toMatchObject({ from: "gil", name: "Gil", amount: 50 });
    expect(await mem.as("bia").claimGift!(gift.id)).toBe(true);
    expect(await mem.as("bia").claimGift!(gift.id)).toBe(false);
  });
});

describe("presentes (telas)", () => {
  let mem: ReturnType<typeof memoryBackend>;
  const befriend = () => {
    mem.friendships.set(
      "gil",
      new Map([["bia", { uid: "bia", name: "Bia", avatar: "panda", at: 1 }]]),
    );
    mem.friendships.set(
      "bia",
      new Map([["gil", { uid: "gil", name: "Gil", avatar: "jogador", at: 1 }]]),
    );
  };
  beforeEach(() => {
    mem = memoryBackend();
    befriend();
    useInbox.setState({ challenges: [], requests: [], friends: [], gifts: [] });
    usePlayGamesStatus.setState({ configured: true, signedIn: true });
    usePlayer.setState({
      player: {
        ...structuredClone(initialPlayer),
        name: "Gil",
        coins: 500,
        tutorialDone: true,
        tourDone: true,
        animations: false,
        sound: false,
        leagueTier: "bronze",
        friendsSeen: ["bia"],
      },
      ready: true,
    });
  });
  afterEach(() => {
    cleanup();
    setOnlineBackend(undefined);
    setLeagueBackend(undefined);
  });
  const app = (path: string, state?: unknown) =>
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: path.split("?")[0],
            search: path.includes("?") ? `?${path.split("?")[1]}` : "",
            state,
          },
        ]}
      >
        <InboxWatcher />
        <NotificationsButton />
        <Routes>
          <Route path="/" element={<p>início</p>} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/jogador/:uid" element={<PlayerProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );

  it("sem Play Games, a janela pede para entrar e não deixa enviar", async () => {
    usePlayGamesStatus.setState({ configured: true, signedIn: false });
    setOnlineBackend(mem.as("gil"));
    app("/profile?aba=amigos");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Enviar um presente para Bia",
      }),
    );
    const sheet = screen.getByRole("dialog", { name: "Presente para Bia" });
    expect(
      within(sheet).getByText(/entre com sua conta do Google Play Games/),
    ).toBeInTheDocument();
    expect(
      within(sheet).queryByRole("button", { name: /Enviar por/ }),
    ).not.toBeInTheDocument();
  });

  it("enviar uma moldura pelo perfil do amigo gasta as moedas e chega na caixa dele", async () => {
    setOnlineBackend(mem.as("gil"));
    app("/jogador/bia", {
      row: { uid: "bia", name: "Bia", avatar: "panda", xp: 10, at: 1 },
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Enviar um presente para Bia",
      }),
    );
    const sheet = screen.getByRole("dialog", { name: "Presente para Bia" });
    fireEvent.click(within(sheet).getByRole("tab", { name: "Molduras" }));
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Lava do Vulcão, 400 moedas" }),
    );
    fireEvent.click(within(sheet).getByLabelText("Valeu pelo duelo!"));
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Enviar por 400 moedas" }),
    );
    expect(
      await within(sheet).findByText(/Presente enviado! Bia vai receber/),
    ).toBeInTheDocument();
    expect(usePlayer.getState().player.coins).toBe(100);
    const [gift] = [...mem.gifts.get("bia")!.values()];
    expect(gift).toMatchObject({ kind: "frame", item: "lava", msg: 2 });
  });

  it("o perfil de quem não é amigo (rival da liga) também tem Enviar presente", async () => {
    setOnlineBackend(mem.as("gil"));
    setLeagueBackend({
      profile: async () => ({
        name: "Rui",
        avatar: "pirata",
        tier: "bronze",
        week: "2026-W49",
        xp: 10,
        duelWins: 3,
        words: 50,
        levels: 4,
        at: 1,
      }),
    } as never);
    app("/jogador/rui", {
      row: { uid: "rui", name: "Rui", avatar: "pirata", xp: 10, at: 1 },
    });
    expect(
      await screen.findByRole("button", { name: /Adicionar amigo/ }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Enviar um presente para Rui" }),
    );
    const sheet = screen.getByRole("dialog", { name: "Presente para Rui" });
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Enviar por 100 moedas" }),
    );
    expect(
      await within(sheet).findByText(/Presente enviado!/),
    ).toBeInTheDocument();
    expect([...mem.gifts.get("rui")!.values()][0]).toMatchObject({
      from: "gil",
      amount: 100,
    });
  });

  it("sem perfil público (e sem amizade), não mostra o presente", async () => {
    setOnlineBackend(mem.as("gil"));
    setLeagueBackend({ profile: async () => null } as never);
    app("/jogador/ze", {
      row: { uid: "ze", name: "Zé", avatar: "pirata", xp: 10, at: 1 },
    });
    expect(
      await screen.findByRole("button", { name: /Adicionar amigo/ }),
    ).toBeInTheDocument();
    await flush();
    expect(
      screen.queryByRole("button", { name: "Enviar um presente para Zé" }),
    ).not.toBeInTheDocument();
  });

  it("sem moedas suficientes, o botão mostra quanto falta", async () => {
    usePlayer.getState().update((p) => ({ ...p, coins: 120 }));
    setOnlineBackend(mem.as("gil"));
    app("/profile?aba=amigos");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Enviar um presente para Bia",
      }),
    );
    const sheet = screen.getByRole("dialog", { name: "Presente para Bia" });
    fireEvent.click(within(sheet).getByRole("tab", { name: "Tabuleiros" }));
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Reino, 800 moedas" }),
    );
    expect(
      within(sheet).getByRole("button", { name: /Faltam 680 moedas/ }),
    ).toBeDisabled();
  });

  it("o presente aparece no sino; abrir credita, mostra o recado e deixa usar o item", async () => {
    await mem.as("bia").sendGift!(
      "gil",
      { kind: "avatar", item: "viking", msg: 1 },
      { name: "Bia", avatar: "panda" },
    );
    setOnlineBackend(mem.as("gil"));
    app("/");
    fireEvent.click(
      await screen.findByRole("button", { name: "Notificações: 1 novidade" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Abrir o presente de Bia" }),
    );
    const reveal = await screen.findByRole("dialog", {
      name: "Presente de Bia",
    });
    expect(
      within(reveal).getByText("“Boa sorte na liga!”"),
    ).toBeInTheDocument();
    expect(usePlayer.getState().player.avatars).toContain("viking");
    expect(mem.gifts.get("gil")?.size).toBe(0);
    fireEvent.click(within(reveal).getByRole("button", { name: "Usar agora" }));
    expect(usePlayer.getState().player.avatar).toBe("viking");
    expect(within(reveal).getByText("Em uso!")).toBeInTheDocument();
  });

  it("moedas recebidas na aba Amigos somam ao saldo", async () => {
    await mem.as("bia").sendGift!(
      "gil",
      { kind: "coins", amount: 200, msg: 0 },
      { name: "Bia", avatar: "panda" },
    );
    setOnlineBackend(mem.as("gil"));
    app("/profile?aba=amigos");
    fireEvent.click(
      await screen.findByRole("button", { name: "Abrir o presente de Bia" }),
    );
    await flush();
    expect(usePlayer.getState().player.coins).toBe(700);
    expect(await screen.findByText("200 moedas")).toBeInTheDocument();
  });
});
