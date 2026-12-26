/**
 * Fluxos da conta Google ou Apple (Perfil → Conta e boas-vindas da web). Plano: docs/planos/login-google.md.
 *
 * Regras que este módulo garante:
 * - ligar o Google ou a Apple mantém o uid (nenhum dado muda de dono);
 * - conta de outro jogador → conflito com escolha explícita; nada é juntado;
 * - antes de trocar de conta ou sair: progresso enviado (fila vazia) + cópia no aparelho + cópia no
 *   servidor; sem isso, a troca/saída NÃO acontece;
 * - moedas e itens ficam como hoje (por aparelho), só o progresso não econômico acompanha a conta.
 */
import { create } from "zustand";
import type { OAuthCredential } from "firebase/auth";
import { DEVICE_KEYS, playerForAccount } from "../game/accountSwitch";
import {
  isBlankProgress,
  mergeProgress,
  progressText,
} from "../game/progressSync";
import { usePlayer } from "../stores/player";
import { backupLocal, latestLocalBackup } from "./backups";
import { accountFlag } from "./featureFlags";
import type {
  AccountInfo,
  AccountSummary,
  LinkOutcome,
  Provider,
} from "./googleAccount";
import { linkAccountOnce, playSaveAllowed } from "./accountLink";
import { playGamesStatus, writeCloudSave } from "./playGames";
import {
  cloudAccount,
  initialPlayer,
  repository,
  wipePlayer,
  type Player,
} from "./repository";
import { track } from "./telemetry";

type GoogleModule = typeof import("./googleAccount");
let loader: () => Promise<GoogleModule> = () => import("./googleAccount");
/** Só para testes: troca o módulo do Firebase por um falso. */
export function setGoogleModuleForTests(fake: () => Promise<GoogleModule>) {
  loader = fake;
}

export interface Conflict {
  provider: Provider;
  credential: OAuthCredential;
  other: { uid: string; summary?: AccountSummary } & AccountInfo;
}

export type SyncState = "off" | "idle" | "syncing" | "ok" | "offline" | "error";
export type Notice =
  | "linked"
  | "switched"
  | "cancelled"
  | "offline"
  | "error"
  | "emailInUse"
  | "pending"
  | "signedOut"
  | "sessionLost"
  | "deleteCancelled";

interface AccountStore {
  busy: boolean;
  sync: SyncState;
  notice?: Notice;
  conflict?: Conflict;
  /** A sessão do Firebase não é mais a conta registrada no aparelho (ver checkSession). */
  mismatch?: "lost" | "other";
  /** Janela de excluir a conta: perguntando ou já excluída (falta recomeçar o jogo). */
  deleting?: "ask" | "done";
}
export const useAccount = create<AccountStore>(() => ({
  busy: false,
  sync: "off",
}));

const player = () => usePlayer.getState().player;
/** Último progresso confirmado no servidor (texto), para saber se há algo pendente. */
let syncedText: string | undefined;

/** O aparelho tem progresso que ainda não foi confirmado no servidor. */
export const hasPendingProgress = () =>
  cloudAccount(player().account) && syncedText !== progressText(player());

/** Recarrega o app depois de trocar de conta (liga, amigos e duelos recomeçam com a conta nova). */
let reload = () => window.location.reload();
export function setReloadForTests(fn: () => void) {
  reload = fn;
}

function setAccount({ uid, google, apple }: { uid: string } & AccountInfo) {
  usePlayer.getState().update((p) => ({
    ...p,
    account: {
      uid,
      ...(google ? { google } : {}),
      ...(apple ? { apple } : {}),
      at: Date.now(),
    },
  }));
}

/**
 * Envia e recebe o progresso não econômico (transação; nunca perde nada de nenhum lado). Só com conta
 * Google ou Apple, flag ligada e a mesma conta na sessão. Devolve se ficou tudo confirmado no servidor.
 */
export async function syncNow(): Promise<boolean> {
  const acc = player().account;
  if (!cloudAccount(acc) || !accountFlag("cloudSyncProgress")) {
    useAccount.setState({ sync: "off" });
    return false;
  }
  if (useAccount.getState().mismatch) return false;
  useAccount.setState({ sync: "syncing" });
  try {
    const g = await loader();
    const session = await g.sessionNow();
    if (session?.uid !== acc.uid) {
      useAccount.setState({
        sync: "error",
        mismatch: session ? "other" : "lost",
      });
      track("cloud_sync_error", { code: "session" });
      return false;
    }
    const saved = await g.syncProgress(acc.uid, player);
    usePlayer.getState().update((p) => mergeProgress(p, saved));
    syncedText = progressText(player());
    useAccount.setState({ sync: "ok" });
    track("cloud_sync_ok");
    return true;
  } catch (e) {
    const code = codeOf(e);
    const offline = code.includes("network") || !navigator.onLine;
    useAccount.setState({ sync: offline ? "offline" : "error" });
    track("cloud_sync_error", { code: code.slice(0, 40) });
    return false;
  }
}

const codeOf = (e: unknown) =>
  typeof e === "object" && e && "code" in e
    ? String((e as { code: unknown }).code)
    : e instanceof Error
      ? e.message
      : "unknown";

/**
 * Confere, na abertura, se a sessão do Firebase ainda é a conta registrada no aparelho. Se não for
 * (dados do navegador apagados, sessão expirada), a sincronização para e o Perfil pede para entrar
 * de novo — nada local é apagado.
 */
export async function checkSession(): Promise<void> {
  const acc = player().account;
  if (!cloudAccount(acc)) return;
  try {
    const g = await loader();
    const session = await g.sessionNow();
    if (session?.uid === acc.uid) {
      useAccount.setState({ mismatch: undefined });
      return;
    }
    useAccount.setState({ mismatch: session ? "other" : "lost" });
    track("account_session_mismatch", { kind: session ? "other" : "lost" });
  } catch {
    /* sem rede: confere na próxima */
  }
}

/** Trata o resultado da ligação (popup, nativo ou volta do redirecionamento). */
async function handleOutcome(
  g: GoogleModule,
  out: LinkOutcome,
  provider: Provider = "google",
) {
  switch (out.kind) {
    case "linked":
      setAccount(out);
      track(`${provider}_link_ok`);
      await backupLocal(out.uid, player(), "link").catch(() => {});
      useAccount.setState({ notice: "linked", mismatch: undefined });
      void syncNow();
      return;
    case "conflict": {
      track(`${provider}_conflict_shown`);
      let other: Conflict["other"];
      try {
        other = await g.peekAccount(out.credential);
      } catch (e) {
        track(`${provider}_link_error`, { code: codeOf(e).slice(0, 40) });
        useAccount.setState({ notice: "error" });
        return;
      }
      const conflict = { provider, credential: out.credential, other };
      // É a própria conta registrada no aparelho (sessão perdida: dados do navegador apagados ou
      // sessão expirada): só entra de novo nela, sem trocar nada do jogador.
      if (other.uid === player().account?.uid) {
        const entered = await g.enterAccount(out.credential);
        setAccount(entered);
        track(`${provider}_session_restored`);
        useAccount.setState({ notice: "linked", mismatch: undefined });
        void syncNow();
        return;
      }
      // Visitante sem progresso nenhum (ex.: abriu a web agora): entrar na conta não arrisca nada;
      // mesmo assim a cópia de segurança é feita.
      const p = player();
      if (!p.account && !p.playGames && isBlankProgress(p)) {
        await switchTo(conflict, "blank");
        return;
      }
      useAccount.setState({ conflict });
      return;
    }
    case "cancelled":
      track(`${provider}_link_cancel`);
      useAccount.setState({ notice: "cancelled" });
      return;
    case "offline":
      track(`${provider}_link_error`, { code: "offline" });
      useAccount.setState({ notice: "offline" });
      return;
    case "emailInUse":
      track(`${provider}_link_error`, { code: "email-in-use" });
      useAccount.setState({ notice: "emailInUse" });
      return;
    case "redirecting":
      return;
    case "error":
      track(`${provider}_link_error`, { code: out.code.slice(0, 40) });
      useAccount.setState({ notice: "error" });
      return;
  }
}

/** "Vincular conta Google" / "Continuar com Google". */
export const linkGoogleFlow = () => linkFlow("google");
/** "Continuar com a Apple" (iPhone). */
export const linkAppleFlow = () => linkFlow("apple");

async function linkFlow(provider: Provider): Promise<void> {
  if (useAccount.getState().busy) return;
  useAccount.setState({ busy: true, notice: undefined });
  track(`${provider}_link_start`);
  try {
    const g = await loader();
    const out = await (provider === "apple" ? g.linkApple() : g.linkGoogle());
    await handleOutcome(g, out, provider);
  } catch (e) {
    track(`${provider}_link_error`, { code: codeOf(e).slice(0, 40) });
    useAccount.setState({ notice: "error" });
  } finally {
    useAccount.setState({ busy: false });
  }
}

/** Na abertura (web): conclui uma ligação que saiu por redirecionamento. */
export async function finishRedirectFlow(): Promise<void> {
  try {
    if (sessionStorage.getItem("wordquest.googleRedirect") === null) return;
  } catch {
    return;
  }
  const g = await loader();
  const out = await g.finishRedirect();
  if (out) await handleOutcome(g, out);
}

/**
 * Antes de sair da conta atual: progresso confirmado no servidor (se a conta tem Google ou Apple) e cópia no
 * aparelho e no servidor. Devolve `false` (e avisa) se algo não deu certo — quem chama NÃO segue.
 */
async function secureCurrent(g: GoogleModule, reason: string) {
  const p = player();
  if (cloudAccount(p.account) && accountFlag("cloudSyncProgress")) {
    if (!(await syncNow())) {
      useAccount.setState({ notice: "pending" });
      return false;
    }
  }
  const session = await g.sessionNow();
  const uid = session?.uid ?? "";
  try {
    await backupLocal(uid, p, reason);
    if (uid) await g.writeServerBackup(uid, p, reason);
  } catch (e) {
    track("backup_error", { code: codeOf(e).slice(0, 40) });
    useAccount.setState({ notice: navigator.onLine ? "error" : "offline" });
    return false;
  }
  return true;
}

/** Jogador novo com os ajustes deste aparelho (para quando ele não tem cópia da conta de destino). */
function freshPlayer(current: Player): Player {
  const fresh: Player = { ...initialPlayer, name: initialPlayer.name };
  for (const k of DEVICE_KEYS)
    (fresh as unknown as Record<string, unknown>)[k] = current[k];
  return fresh;
}

/** Troca confirmada: entra na conta do conflito NESTE aparelho, sem juntar nada. */
async function switchTo(conflict: Conflict, why: "confirmed" | "blank") {
  const g = await loader();
  if (!(await secureCurrent(g, "switch"))) return;
  let entered: { uid: string } & AccountInfo;
  try {
    entered = await g.enterAccount(conflict.credential);
  } catch (e) {
    const code = codeOf(e);
    track(`${conflict.provider}_switch_error`, { code: code.slice(0, 40) });
    useAccount.setState({
      notice: code.includes("network") ? "offline" : "error",
    });
    return;
  }
  await completeSwitch(g, entered);
  track(`${conflict.provider}_conflict_choice`, { choice: "switch", why });
}

/**
 * Monta o jogador da conta em que o aparelho entrou e recarrega. Também conserta um aparelho que
 * ficou no meio de uma troca (sessão na conta nova, jogador ainda o da antiga): a antiga já foi
 * copiada antes da troca, então substituir é seguro.
 */
async function completeSwitch(
  g: GoogleModule,
  entered: { uid: string } & AccountInfo,
) {
  const current = player();
  const [backup, progress] = await Promise.all([
    latestLocalBackup(entered.uid).catch(() => undefined),
    g.readProgress(entered.uid).catch(() => undefined),
  ]);
  const next = playerForAccount(current, entered, {
    fresh: freshPlayer(current),
    ...(backup ? { backup } : {}),
    ...(progress ? { progress } : {}),
  });
  usePlayer.getState().update(() => next);
  await repository.save(next);
  useAccount.setState({ conflict: undefined, notice: "switched" });
  reload();
}

/**
 * O jogador pode trazer a conta Google para o perfil deste aparelho só quando o perfil da conta
 * Google tem menos (ou o mesmo) progresso: assim ninguém solta, sem querer, um perfil maior.
 */
export function canMoveGoogleHere(me: Player, other?: AccountSummary) {
  if (!other) return false;
  const words = Object.values(me.wordsFound).reduce((a, l) => a + l.length, 0);
  return other.levels <= Object.keys(me.stars).length && other.words <= words;
}

/** Liga a conta Google a ESTE perfil, soltando-a do outro (que continua existindo, sem conta). */
async function moveHere(conflict: Conflict) {
  // Só o Google: o token da Apple não serve para os dois passos (soltar de lá e ligar aqui).
  if (conflict.provider !== "google") return;
  if (!canMoveGoogleHere(player(), conflict.other.summary)) return;
  const g = await loader();
  const uid = player().account?.uid ?? (await g.sessionNow())?.uid ?? "";
  try {
    await backupLocal(uid, player(), "move");
  } catch (e) {
    track("backup_error", { code: codeOf(e).slice(0, 40) });
    useAccount.setState({ notice: "error" });
    return;
  }
  let linked: { uid: string } & AccountInfo;
  try {
    linked = await g.moveGoogleHere(conflict.credential);
  } catch (e) {
    const code = codeOf(e);
    track("google_move_error", { code: code.slice(0, 40) });
    useAccount.setState({
      notice: code.includes("network") ? "offline" : "error",
    });
    return;
  }
  setAccount(linked);
  track("google_conflict_choice", { choice: "move" });
  useAccount.setState({
    conflict: undefined,
    notice: "linked",
    mismatch: undefined,
  });
  void syncNow();
}

/** Botões do conflito. */
export async function resolveConflict(choice: "stay" | "switch" | "move") {
  const conflict = useAccount.getState().conflict;
  if (!conflict) return;
  if (choice === "stay") {
    track(`${conflict.provider}_conflict_choice`, { choice: "stay" });
    useAccount.setState({ conflict: undefined });
    return;
  }
  useAccount.setState({ busy: true, notice: undefined });
  try {
    if (choice === "move") await moveHere(conflict);
    else await switchTo(conflict, "confirmed");
  } finally {
    useAccount.setState({ busy: false });
  }
}

/**
 * A sessão do aparelho está noutra conta (troca interrompida no meio): conclui a troca para
 * a conta da sessão. O jogador atual é copiado antes.
 */
export async function repairMismatch(): Promise<void> {
  const g = await loader();
  const session = await g.sessionNow();
  if (!session?.google && !session?.apple) return;
  await backupLocal(player().account?.uid ?? "", player(), "repair");
  await completeSwitch(g, session);
}

/**
 * Sair da conta (só na web). Exige progresso confirmado e as cópias de segurança; depois deixa este
 * navegador como um visitante novo (computador compartilhado não herda a conta).
 */
export async function signOutFlow(): Promise<void> {
  if (useAccount.getState().busy) return;
  useAccount.setState({ busy: true, notice: undefined });
  try {
    const g = await loader();
    if (!(await secureCurrent(g, "signout"))) return;
    await g.signOutAccount();
    const fresh = freshPlayer(player());
    const { account: _a, ...rest } = fresh;
    usePlayer.getState().update(() => rest);
    await repository.save(rest);
    syncedText = undefined;
    track("google_signout");
    useAccount.setState({ notice: "signedOut", sync: "off" });
    reload();
  } catch (e) {
    track("google_signout_error", { code: codeOf(e).slice(0, 40) });
    useAccount.setState({ notice: "error" });
  } finally {
    useAccount.setState({ busy: false });
  }
}

/** Dados do jogador que ficam fora do banco local: temas criados, código da medição e a saída pendente. */
const PLAYER_KEYS = ["wordquest.temasIA", "wq-anon", "wq-abandon"];

export const askDelete = () => {
  track("account_delete_open");
  useAccount.setState({ deleting: "ask", notice: undefined });
};
export const cancelDelete = () =>
  useAccount.setState({ deleting: undefined, notice: undefined });

/**
 * Android: o progresso também fica nos Jogos salvos do Play Games e voltaria sozinho na próxima
 * abertura. Diz se o do celular é deste jogador (o de outro perfil não é tocado).
 */
async function ownsPlaySave(): Promise<boolean> {
  if (!(await playGamesStatus()).signedIn) return false;
  const google = !!player().account?.google;
  return playSaveAllowed(google, google ? await linkAccountOnce() : "skipped");
}

/**
 * Excluir a conta, já confirmado: servidor, Jogos salvos do Play Games e aparelho, nesta ordem. Se o
 * servidor falhar, nada muda no aparelho e dá para tentar de novo.
 */
export async function deleteAccountFlow(): Promise<void> {
  if (useAccount.getState().busy) return;
  useAccount.setState({ busy: true, notice: undefined });
  try {
    const g = await loader();
    const acc = player().account;
    const session = await g.sessionNow();
    // A sessão é de outra conta (ou se perdeu): excluir agora apagaria a conta errada.
    if (cloudAccount(acc) && session?.uid !== acc.uid) {
      useAccount.setState({
        deleting: undefined,
        mismatch: session ? "other" : "lost",
      });
      return;
    }
    const playSave = await ownsPlaySave();
    await g.deleteAccount();
    if (playSave) await writeCloudSave("{}", "WordQuest");
    usePlayer.setState({ player: initialPlayer });
    syncedText = undefined;
    await wipePlayer(session?.uid);
    for (const key of PLAYER_KEYS) localStorage.removeItem(key);
    track("account_deleted");
    useAccount.setState({ deleting: "done", sync: "off" });
  } catch (e) {
    const code = codeOf(e);
    if (code === "cancelled") {
      useAccount.setState({ notice: "deleteCancelled" });
      return;
    }
    track("account_delete_error", { code: code.slice(0, 40) });
    useAccount.setState({
      notice:
        code.includes("network") || !navigator.onLine ? "offline" : "error",
    });
  } finally {
    useAccount.setState({ busy: false });
  }
}

/** Depois de excluir: o jogo recomeça do início, como recém-instalado. */
export function restartAfterDelete() {
  window.history.replaceState(null, "", "/");
  reload();
}
