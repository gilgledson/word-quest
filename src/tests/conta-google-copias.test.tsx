import "fake-indexeddb/auto";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AccountWelcome } from "../features/AccountCard";
import {
  backupLocal,
  latestLocalBackup,
  LOCAL_BACKUPS_MAX,
} from "../services/backups";
import { backupStore, initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";
import { inAppBrowser } from "../services/googleAvailable";

beforeEach(async () => {
  await backupStore.delete((await backupStore.list()).map((b) => b.id!));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Cópias de segurança no aparelho", () => {
  it("guarda o jogador inteiro, com moedas e itens", async () => {
    await backupLocal(
      "A",
      { ...initialPlayer, coins: 2500, avatars: ["viking"] },
      "switch",
    );
    const b = await latestLocalBackup("A");
    expect(b?.coins).toBe(2500);
    expect(b?.avatars).toEqual(["viking"]);
  });

  it("limita a quantidade, mas nunca apaga a cópia mais recente de cada conta", async () => {
    await backupLocal("ANTIGA", { ...initialPlayer, coins: 7 }, "switch", 1);
    for (let i = 0; i < LOCAL_BACKUPS_MAX + 5; i++)
      await backupLocal("A", { ...initialPlayer, coins: i }, "link", 100 + i);
    const all = await backupStore.list();
    expect(all.length).toBeLessThanOrEqual(LOCAL_BACKUPS_MAX + 1);
    expect((await latestLocalBackup("ANTIGA"))?.coins).toBe(7);
    expect((await latestLocalBackup("A"))?.coins).toBe(LOCAL_BACKUPS_MAX + 4);
  });
});

describe("Boas-vindas da web", () => {
  const set = (stars: Record<string, number>, seen = false) =>
    usePlayer.setState({
      ready: true,
      player: { ...initialPlayer, stars, accountWelcomeSeen: seen },
    });

  it("nunca antes da 1ª vitória (não atrapalha a 1ª partida)", () => {
    localStorage.setItem("wordquest.googleLink", "1");
    set({});
    const { container } = render(<AccountWelcome />);
    expect(container).toBeEmptyDOMElement();
  });

  it("depois da 1ª vitória oferece Google e visitante; visitante fecha de vez", () => {
    localStorage.setItem("wordquest.googleLink", "1");
    set({ "v-1": 3 });
    render(<AccountWelcome />);
    expect(screen.getByText("Bem-vindo ao WordQuest!")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Continuar com Google/ }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Continuar como visitante/ }),
    );
    expect(usePlayer.getState().player.accountWelcomeSeen).toBe(true);
  });

  it("com a flag desligada não aparece", () => {
    set({ "v-1": 3 });
    const { container } = render(<AccountWelcome />);
    expect(container).toBeEmptyDOMElement();
  });

  it("reconhece navegador embutido de app (o Google recusa o login nele)", () => {
    expect(inAppBrowser("Mozilla/5.0 ... Instagram 300.0")).toBe(true);
    expect(
      inAppBrowser("Mozilla/5.0 (Linux; Android 14; wv) [FBAN/FB4A]"),
    ).toBe(true);
    expect(inAppBrowser("Mozilla/5.0 (Macintosh) Safari/605.1.15")).toBe(false);
  });
});
