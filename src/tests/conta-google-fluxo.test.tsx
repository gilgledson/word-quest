import "fake-indexeddb/auto";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OAuthCredential } from "firebase/auth";
import { toProgress, type ProgressSave } from "../game/progressSync";
import {
  canMoveGoogleHere,
  deleteAccountFlow,
  hasPendingProgress,
  linkAppleFlow,
  linkGoogleFlow,
  resolveConflict,
  setGoogleModuleForTests,
  setReloadForTests,
  signOutFlow,
  syncNow,
  useAccount,
} from "../services/accountFlow";
import { latestLocalBackup } from "../services/backups";
import type { LinkOutcome } from "../services/googleAccount";
import {
  backupStore,
  initialPlayer,
  repository,
  type Player,
} from "../services/repository";
import { usePlayer } from "../stores/player";
import {
  AccountCard,
  ConflictDialog,
  DeleteDialog,
} from "../features/AccountCard";

/** Firebase falso: guarda o "banco" em memória e registra a ordem das chamadas. */
function fakeGoogle() {
  const calls: string[] = [];
  const state = {
    session: { uid: "A" } as
      { uid: string; google?: { email?: string } } | undefined,
    linkResult: { kind: "cancelled" } as LinkOutcome,
    progress: {} as Record<string, ProgressSave>,
    serverBackups: [] as { uid: string; reason: string; coins: number }[],
    failBackup: false,
    failSync: false,
    failMove: false,
    failDelete: "",
    peek: { uid: "B", google: { email: "b@x" } } as {
      uid: string;
      google?: { email?: string };
      apple?: { email?: string };
      summary?: { levels: number; words: number; name?: string };
    },
  };
  const mod = {
    linkGoogle: vi.fn(async () => {
      calls.push("link");
      if (state.linkResult.kind === "linked")
        state.session = {
          uid: state.linkResult.uid,
          google: state.linkResult.google,
        };
      return state.linkResult;
    }),
    linkApple: vi.fn(async () => {
      calls.push("linkApple");
      return state.linkResult;
    }),
    finishRedirect: vi.fn(async () => undefined),
    peekAccount: vi.fn(async () => {
      calls.push("peek");
      return state.peek;
    }),
    enterAccount: vi.fn(async () => {
      calls.push("enter");
      const { summary: _summary, ...account } = state.peek;
      state.session = account;
      return account;
    }),
    moveGoogleHere: vi.fn(async () => {
      calls.push("move");
      if (state.failMove)
        throw Object.assign(new Error("x"), { code: "auth/internal-error" });
      state.session = { uid: "A", google: state.peek.google };
      return { uid: "A", google: state.peek.google };
    }),
    sessionNow: vi.fn(async () => state.session),
    signOutAccount: vi.fn(async () => {
      calls.push("signout");
      state.session = undefined;
    }),
    deleteAccount: vi.fn(async () => {
      calls.push("delete");
      if (state.failDelete)
        throw Object.assign(new Error("x"), { code: state.failDelete });
      state.session = undefined;
    }),
    writeServerBackup: vi.fn(async (uid: string, p: Player, reason: string) => {
      calls.push(`serverBackup:${uid}`);
      if (state.failBackup)
        throw Object.assign(new Error("x"), { code: "network" });
      state.serverBackups.push({ uid, reason, coins: p.coins });
    }),
    readProgress: vi.fn(async (uid: string) => state.progress[uid]),
    syncProgress: vi.fn(async (uid: string, local: () => Player) => {
      calls.push(`sync:${uid}`);
      if (state.failSync)
        throw Object.assign(new Error("x"), {
          code: "auth/network-request-failed",
        });
      const merged = toProgress(local());
      state.progress[uid] = merged;
      return merged;
    }),
  };
  return { calls, state, mod };
}

let fake: ReturnType<typeof fakeGoogle>;
const reload = vi.fn();
const cred = { providerId: "google.com" } as OAuthCredential;

const setPlayer = (p: Partial<Player>) =>
  usePlayer.setState({
    player: { ...initialPlayer, name: "Ana", ...p },
    ready: true,
  });

beforeEach(async () => {
  localStorage.setItem("wordquest.googleLink", "1");
  localStorage.setItem("wordquest.cloudSyncProgress", "1");
  fake = fakeGoogle();
  setGoogleModuleForTests(async () => fake.mod as never);
  setReloadForTests(reload);
  reload.mockClear();
  useAccount.setState({
    busy: false,
    sync: "off",
    notice: undefined,
    conflict: undefined,
    mismatch: undefined,
  });
  await backupStore.delete((await backupStore.list()).map((b) => b.id!));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Vincular conta Google", () => {
  it("liga mantendo o uid, guarda cópia e envia o progresso", async () => {
    setPlayer({ coins: 2500, stars: { "v-1": 3 } });
    fake.state.linkResult = {
      kind: "linked",
      uid: "A",
      google: { email: "a@x" },
    };
    await linkGoogleFlow();
    const p = usePlayer.getState().player;
    expect(p.account?.uid).toBe("A");
    expect(p.account?.google).toEqual({ email: "a@x" });
    expect(p.coins).toBe(2500);
    expect(useAccount.getState().notice).toBe("linked");
    expect((await latestLocalBackup("A"))?.coins).toBe(2500);
    await vi.waitFor(() => expect(fake.calls).toContain("sync:A"));
    expect(fake.state.progress.A.stars).toEqual({ "v-1": 3 });
  });

  it("cancelar não muda nada", async () => {
    setPlayer({ coins: 10 });
    await linkGoogleFlow();
    expect(usePlayer.getState().player.account).toBeUndefined();
    expect(useAccount.getState().notice).toBe("cancelled");
  });

  it("sem conexão avisa e não muda nada", async () => {
    setPlayer({});
    fake.state.linkResult = { kind: "offline" };
    await linkGoogleFlow();
    expect(usePlayer.getState().player.account).toBeUndefined();
    expect(useAccount.getState().notice).toBe("offline");
  });
});

describe("Conta Google que já tem outro perfil", () => {
  beforeEach(() => {
    fake.state.linkResult = { kind: "conflict", credential: cred };
    fake.state.progress.B = toProgress({
      ...initialPlayer,
      name: "Bia",
      stars: { "v-7": 2 },
    });
  });

  it("mostra a escolha; 'continuar neste perfil' não troca nada", async () => {
    setPlayer({ coins: 700, stars: { "v-1": 3 } });
    await linkGoogleFlow();
    expect(useAccount.getState().conflict?.other.uid).toBe("B");
    expect(fake.calls).not.toContain("enter");
    await resolveConflict("stay");
    expect(useAccount.getState().conflict).toBeUndefined();
    expect(usePlayer.getState().player.coins).toBe(700);
    expect(fake.calls).not.toContain("enter");
  });

  it("trocar: copia antes (aparelho e servidor), entra e NÃO mescla", async () => {
    setPlayer({ coins: 700, stars: { "v-1": 3 } });
    await linkGoogleFlow();
    await resolveConflict("switch");
    const order = fake.calls.filter((c) => c !== "link" && c !== "peek");
    expect(order.indexOf("serverBackup:A")).toBeLessThan(
      order.indexOf("enter"),
    );
    expect(fake.state.serverBackups).toEqual([
      { uid: "A", reason: "switch", coins: 700 },
    ]);
    expect((await latestLocalBackup("A"))?.coins).toBe(700);
    const p = usePlayer.getState().player;
    expect(p.account?.uid).toBe("B");
    expect(p.stars).toEqual({ "v-7": 2 }); // sem as fases de A
    expect(p.coins).toBe(initialPlayer.coins); // moedas de A ficaram na cópia
    expect(reload).toHaveBeenCalled();
  });

  it("sem conseguir a cópia no servidor, NÃO troca", async () => {
    setPlayer({ coins: 700, stars: { "v-1": 3 } });
    fake.state.failBackup = true;
    await linkGoogleFlow();
    await resolveConflict("switch");
    expect(fake.calls).not.toContain("enter");
    expect(usePlayer.getState().player.coins).toBe(700);
    expect(reload).not.toHaveBeenCalled();
  });

  it("com progresso pendente que não sobe, NÃO troca (nada descartado)", async () => {
    setPlayer({
      coins: 50,
      stars: { "v-1": 3 },
      account: { uid: "A", google: { email: "a@x" }, at: 1 },
    });
    fake.state.session = { uid: "A", google: { email: "a@x" } };
    fake.state.failSync = true;
    await linkGoogleFlow();
    // conta já tem Google: a ligação não é tentada; simula o conflito direto
    useAccount.setState({
      conflict: {
        provider: "google",
        credential: cred,
        other: fake.state.peek,
      },
    });
    await resolveConflict("switch");
    expect(fake.calls).not.toContain("enter");
    expect(useAccount.getState().notice).toBe("pending");
    expect(usePlayer.getState().player.stars).toEqual({ "v-1": 3 });
  });

  it("visitante sem progresso entra direto (ainda com cópia)", async () => {
    setPlayer({});
    await linkGoogleFlow();
    expect(fake.calls).toContain("serverBackup:A");
    expect(usePlayer.getState().player.account?.uid).toBe("B");
    expect(usePlayer.getState().player.stars).toEqual({ "v-7": 2 });
  });

  it("voltando a um aparelho que já esteve na conta: devolve a carteira daquela conta", async () => {
    setPlayer({ coins: 5, stars: { "v-1": 1 } });
    // cópia antiga da conta B guardada neste aparelho
    await backupStore.add({
      uid: "B",
      at: 1,
      reason: "switch",
      data: { ...initialPlayer, name: "Bia", coins: 888 },
    });
    await linkGoogleFlow();
    await resolveConflict("switch");
    expect(usePlayer.getState().player.coins).toBe(888);
  });

  it("sessão perdida da própria conta: só entra de novo, sem trocar o jogador", async () => {
    setPlayer({
      coins: 333,
      stars: { "v-1": 3 },
      account: { uid: "B", google: { email: "b@x" }, at: 1 },
    });
    fake.state.session = { uid: "NOVO" };
    fake.mod.linkGoogle.mockResolvedValueOnce({
      kind: "conflict",
      credential: cred,
    });
    await linkGoogleFlow();
    expect(fake.calls).toContain("enter");
    expect(fake.calls.some((c) => c.startsWith("serverBackup"))).toBe(false);
    expect(usePlayer.getState().player.coins).toBe(333);
    expect(usePlayer.getState().player.stars).toEqual({ "v-1": 3 });
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("Ligar o Google a este perfil (conflito)", () => {
  const small = { levels: 3, words: 31, name: "Explorador" };
  beforeEach(() => {
    fake.state.linkResult = { kind: "conflict", credential: cred };
    fake.state.peek = { uid: "B", google: { email: "b@x" }, summary: small };
  });
  const bigPlayer = {
    coins: 420,
    stars: { "v-1": 3, "v-2": 3, "v-3": 2, "v-4": 1 },
    wordsFound: { "v-1": ["CASA", "SOL"], "v-2": Array(40).fill("X") },
  };

  it("perfil do aparelho maior: liga aqui, mantém tudo e guarda cópia antes", async () => {
    setPlayer(bigPlayer);
    await linkGoogleFlow();
    await resolveConflict("move");
    expect(fake.calls).toContain("move");
    expect(fake.calls).not.toContain("enter");
    const p = usePlayer.getState().player;
    expect(p.account?.uid).toBe("A");
    expect(p.account?.google).toEqual({ email: "b@x" });
    expect(p.coins).toBe(420);
    expect(p.stars).toEqual(bigPlayer.stars);
    expect((await latestLocalBackup("A"))?.coins).toBe(420);
    expect(useAccount.getState().conflict).toBeUndefined();
    expect(useAccount.getState().notice).toBe("linked");
    expect(reload).not.toHaveBeenCalled();
  });

  it("perfil da conta Google maior: a opção não existe e o fluxo recusa", async () => {
    setPlayer({ stars: { "v-1": 1 }, wordsFound: { "v-1": ["CASA"] } });
    await linkGoogleFlow();
    await resolveConflict("move");
    expect(fake.calls).not.toContain("move");
    expect(usePlayer.getState().player.account).toBeUndefined();
    expect(canMoveGoogleHere(usePlayer.getState().player, small)).toBe(false);
    expect(canMoveGoogleHere(usePlayer.getState().player, undefined)).toBe(
      false,
    );
  });

  it("falha ao ligar: nada muda e a escolha continua aberta", async () => {
    setPlayer(bigPlayer);
    fake.state.failMove = true;
    await linkGoogleFlow();
    await resolveConflict("move");
    expect(usePlayer.getState().player.account).toBeUndefined();
    expect(useAccount.getState().conflict).toBeDefined();
    expect(useAccount.getState().notice).toBe("error");
  });

  it("janela: mostra 'Ligar o Google a este perfil' e pede confirmação", async () => {
    setPlayer(bigPlayer);
    await linkGoogleFlow();
    render(<ConflictDialog />);
    fireEvent.click(screen.getByText("Ligar o Google a este perfil"));
    expect(
      screen.getByText(/O perfil "Explorador" deixa de abrir/),
    ).toBeTruthy();
    expect(fake.calls).not.toContain("move");
    await act(async () => {
      fireEvent.click(screen.getByText("Sim, ligar a este perfil"));
    });
    await waitFor(() => expect(fake.calls).toContain("move"));
  });

  it("janela sem a opção quando o outro perfil é maior", async () => {
    setPlayer({ stars: { "v-1": 1 } });
    await linkGoogleFlow();
    render(<ConflictDialog />);
    expect(screen.queryByText("Ligar o Google a este perfil")).toBeNull();
    expect(screen.getByText("Continuar neste perfil")).toBeTruthy();
  });
});

describe("Sincronização e saída", () => {
  const linked = {
    account: { uid: "A", google: { email: "a@x" }, at: 1 },
  };

  it("sem conexão, o progresso fica pendente e é enviado ao voltar", async () => {
    setPlayer({ ...linked, stars: { "v-1": 1 } });
    fake.state.session = { uid: "A", google: { email: "a@x" } };
    fake.state.failSync = true;
    expect(await syncNow()).toBe(false);
    expect(hasPendingProgress()).toBe(true);
    fake.state.failSync = false;
    expect(await syncNow()).toBe(true);
    expect(hasPendingProgress()).toBe(false);
    expect(fake.state.progress.A.stars).toEqual({ "v-1": 1 });
  });

  it("sessão de outra conta: não envia nada (nunca grava no perfil errado)", async () => {
    setPlayer({ ...linked });
    fake.state.session = { uid: "OUTRO" };
    expect(await syncNow()).toBe(false);
    expect(fake.calls.some((c) => c.startsWith("sync"))).toBe(false);
    expect(useAccount.getState().mismatch).toBe("other");
  });

  it("flag desligada pausa a sincronização sem apagar nada", async () => {
    localStorage.setItem("wordquest.cloudSyncProgress", "0");
    setPlayer({ ...linked, stars: { "v-1": 2 } });
    expect(await syncNow()).toBe(false);
    expect(usePlayer.getState().player.account?.uid).toBe("A");
    expect(usePlayer.getState().player.stars).toEqual({ "v-1": 2 });
  });

  it("sair com progresso que não sobe: bloqueado", async () => {
    setPlayer({ ...linked, stars: { "v-1": 3 } });
    fake.state.session = { uid: "A", google: { email: "a@x" } };
    fake.state.failSync = true;
    await signOutFlow();
    expect(fake.calls).not.toContain("signout");
    expect(useAccount.getState().notice).toBe("pending");
    expect(usePlayer.getState().player.account?.uid).toBe("A");
  });

  it("sair: envia, copia e deixa o navegador como visitante novo", async () => {
    setPlayer({ ...linked, coins: 1200, stars: { "v-1": 3 } });
    fake.state.session = { uid: "A", google: { email: "a@x" } };
    await signOutFlow();
    expect(fake.calls).toEqual(["sync:A", "serverBackup:A", "signout"]);
    expect((await latestLocalBackup("A"))?.coins).toBe(1200);
    const p = usePlayer.getState().player;
    expect(p.account).toBeUndefined();
    expect(p.stars).toEqual({});
    expect(reload).toHaveBeenCalled();
  });
});

describe("Cartão Conta vinculada", () => {
  it("com a flag desligada e sem conta, não aparece", () => {
    localStorage.setItem("wordquest.googleLink", "0");
    setPlayer({});
    const { container } = render(<AccountCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it("visitante vê o convite e o limite da 1ª versão", () => {
    setPlayer({});
    render(<AccountCard />);
    expect(
      screen.getByRole("button", { name: /Vincular conta Google/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Moedas e itens ainda ficam em cada aparelho/),
    ).toBeInTheDocument();
  });

  it("conta ligada aparece mesmo com novas ligações desligadas", () => {
    localStorage.setItem("wordquest.googleLink", "0");
    setPlayer({ account: { uid: "A", google: { email: "a@x" }, at: 1 } });
    render(<AccountCard />);
    expect(screen.getByText("Conta Google: a@x")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Sair da conta/ }),
    ).toBeInTheDocument();
  });

  it("tocar em vincular chama o login", async () => {
    setPlayer({});
    render(<AccountCard />);
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Vincular conta Google/ }),
      );
    });
    expect(fake.mod.linkGoogle).toHaveBeenCalled();
  });
});

describe("Conta Apple (iPhone)", () => {
  const appleCred = { providerId: "apple.com" } as OAuthCredential;

  it("liga mantendo o uid e passa a guardar o progresso na nuvem", async () => {
    setPlayer({ coins: 300, stars: { "v-1": 2 } });
    fake.state.linkResult = { kind: "linked", uid: "A", apple: {} };
    await linkAppleFlow();
    const p = usePlayer.getState().player;
    expect(p.account).toMatchObject({ uid: "A", apple: {} });
    expect(p.account?.google).toBeUndefined();
    expect(p.coins).toBe(300);
    await waitFor(() =>
      expect(fake.state.progress.A?.stars).toEqual({ "v-1": 2 }),
    );
  });

  it("e-mail já usado em outra conta: avisa e não muda nada", async () => {
    setPlayer({ stars: { "v-1": 2 } });
    fake.state.linkResult = { kind: "emailInUse" };
    render(<AccountCard />);
    await act(async () => {
      await linkAppleFlow();
    });
    expect(usePlayer.getState().player.account).toBeUndefined();
    expect(screen.getByText(/já está em outra conta/)).toBeInTheDocument();
  });

  it("conta Apple de outro perfil: mostra a escolha com o nome certo e troca com cópia", async () => {
    setPlayer({ coins: 900, stars: { "v-1": 3, "v-2": 3 } });
    fake.state.linkResult = { kind: "conflict", credential: appleCred };
    fake.state.peek = {
      uid: "B",
      apple: { email: "b@x" },
      summary: { levels: 1, words: 0 },
    };
    await linkAppleFlow();
    render(<ConflictDialog />);
    expect(
      screen.getByText("Esta conta Apple já tem outro perfil"),
    ).toBeInTheDocument();
    // Trazer a conta para este perfil só existe no Google.
    expect(screen.queryByText("Ligar o Google a este perfil")).toBeNull();
    await act(async () => {
      await resolveConflict("move");
    });
    expect(fake.calls).not.toContain("move");
    await act(async () => {
      await resolveConflict("switch");
    });
    expect(fake.calls.indexOf("serverBackup:A")).toBeLessThan(
      fake.calls.indexOf("enter"),
    );
    expect(usePlayer.getState().player.account).toMatchObject({
      uid: "B",
      apple: { email: "b@x" },
    });
  });

  it("pede a credencial de volta ao Firebase (o token da Apple só vale uma vez)", async () => {
    // Com o SDK de verdade: se uma atualização mudar o `buildRequest`, este teste avisa.
    const { OAuthProvider } = await import("firebase/auth");
    const { askBack } = await import("../services/googleAccount");
    const c = askBack(
      new OAuthProvider("apple.com").credential({
        idToken: "t",
        rawNonce: "n",
      }),
    ) as unknown as { buildRequest: () => Record<string, unknown> };
    const request = c.buildRequest();
    expect(request.returnIdpCredential).toBe(true);
    expect(request.postBody).toContain("id_token=t");
  });

  it("no cartão: esconde o e-mail da Apple e oferece vincular o Google", () => {
    setPlayer({
      account: {
        uid: "A",
        apple: { email: "abc@privaterelay.appleid.com" },
        at: 1,
      },
    });
    render(<AccountCard />);
    expect(screen.getByText("Conta Apple vinculada.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Vincular conta Google/ }),
    ).toBeInTheDocument();
  });
});

describe("Excluir a conta", () => {
  const linked = { uid: "A", google: { email: "a@x" }, at: 1 };
  beforeEach(async () => {
    useAccount.setState({ deleting: undefined });
    fake.state.session = { uid: "A", google: { email: "a@x" } };
    setPlayer({ coins: 900, account: linked });
    await repository.save(usePlayer.getState().player);
  });

  it("apaga no servidor e no aparelho, sem tocar nas cópias de outra conta", async () => {
    const data = usePlayer.getState().player;
    await backupStore.add({ uid: "A", at: 1, reason: "link", data });
    await backupStore.add({ uid: "B", at: 2, reason: "switch", data });
    localStorage.setItem("wordquest.temasIA", "{}");
    render(<AccountCard />);
    fireEvent.click(screen.getByRole("button", { name: "Excluir conta" }));
    expect(fake.calls).not.toContain("delete");
    render(<DeleteDialog />);
    fireEvent.click(
      screen.getByRole("button", { name: "Excluir para sempre" }),
    );
    await screen.findByText("Conta excluída");
    expect(fake.calls).toContain("delete");
    expect(await repository.load()).toBeUndefined();
    expect(await latestLocalBackup("A")).toBeUndefined();
    expect(await latestLocalBackup("B")).toBeDefined();
    expect(localStorage.getItem("wordquest.temasIA")).toBeNull();
    expect(usePlayer.getState().player.coins).toBe(initialPlayer.coins);
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Começar de novo" }));
    expect(reload).toHaveBeenCalled();
  });

  it.each([
    ["functions/internal", "error"],
    ["cancelled", "deleteCancelled"],
  ])("falha %s: nada muda no aparelho", async (code, notice) => {
    useAccount.setState({ deleting: "ask" });
    fake.state.failDelete = code;
    await deleteAccountFlow();
    expect(useAccount.getState()).toMatchObject({
      notice,
      deleting: "ask",
      busy: false,
    });
    expect((await repository.load())?.coins).toBe(900);
    expect(usePlayer.getState().player.coins).toBe(900);
  });

  it("sessão em outra conta: não exclui a conta errada", async () => {
    fake.state.session = { uid: "B" };
    await deleteAccountFlow();
    expect(fake.calls).not.toContain("delete");
    expect(useAccount.getState().mismatch).toBe("other");
    expect(usePlayer.getState().player.coins).toBe(900);
  });

  it("visitante também pode excluir", async () => {
    fake.state.session = { uid: "V" };
    setPlayer({ coins: 900 });
    await deleteAccountFlow();
    expect(fake.calls).toContain("delete");
    expect(useAccount.getState().deleting).toBe("done");
  });
});
