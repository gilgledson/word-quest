/**
 * Conta Google ou Apple ligada ao jogador (plano: docs/planos/login-google.md). Só este módulo fala com o
 * Firebase Auth/Database para isso e ele só é baixado quando o jogador usa a conta (import dinâmico
 * em services/accountFlow).
 *
 * - A identidade do jogador continua sendo o uid do Firebase: ligar o Google (`linkWithCredential`)
 *   mantém o uid, então liga, amigos, duelos e compras ficam onde estão.
 * - Quem prova a conta Google é o próprio Firebase Auth (confere o token do Google no servidor dele);
 *   o app nunca aceita um uid vindo de fora.
 * - Web: popup a partir do toque; popup bloqueado → redirecionamento. Android: Credential Manager
 *   nativo (plugin GoogleSignIn) devolve um ID token do Google — nada de OAuth dentro da WebView.
 *   iPhone: o plugin SignIn faz o mesmo para o Google e para a Apple.
 * - Nenhum token, e-mail ou id vai para logs ou telemetria.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { deleteApp, initializeApp } from "firebase/app";
import {
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  linkWithCredential,
  linkWithPopup,
  linkWithRedirect,
  OAuthProvider,
  signInWithCredential,
  signOut,
  unlink,
  updateCurrentUser,
  type Auth,
  type OAuthCredential,
  type User,
} from "firebase/auth";
import {
  get,
  getDatabase,
  push,
  ref,
  runTransaction,
  set,
} from "firebase/database";
import { getFunctions, httpsCallable } from "firebase/functions";
import { firebaseApp } from "./firebaseApp";
import { firebaseAuth } from "./firebaseAuth";
import { firebaseConfig, googleWebClientId } from "./firebaseConfig";
import { firebaseUid, resetFirebaseUid } from "./firebaseUser";
import { isIos } from "./ios";
import {
  fromNode,
  mergeProgress,
  toNode,
  toProgress,
  type ProgressSave,
} from "../game/progressSync";
import type { Player } from "./repository";
import { track } from "./telemetry";

export interface GoogleInfo {
  email?: string;
  name?: string;
}
export interface AppleInfo {
  email?: string;
}
export type Provider = "google" | "apple";
/** O que está ligado a uma conta do Firebase. */
export interface AccountInfo {
  google?: GoogleInfo;
  apple?: AppleInfo;
}
/** Resumo de uma conta para a escolha no conflito (sem e-mail nem ids). */
export interface AccountSummary {
  name?: string;
  avatar?: string;
  tier?: string;
  levels: number;
  words: number;
}

export type LinkOutcome =
  | ({ kind: "linked"; uid: string } & AccountInfo)
  | { kind: "cancelled" }
  | { kind: "offline" }
  | { kind: "redirecting" }
  | { kind: "conflict"; credential: OAuthCredential }
  /** O e-mail já é de outra conta do jogo, ligada pelo outro provedor. */
  | { kind: "emailInUse" }
  | { kind: "error"; code: string };

interface GoogleSignInPlugin {
  idToken(options: { serverClientId: string }): Promise<{ idToken: string }>;
  signOut(): Promise<void>;
}
const NativeGoogle = registerPlugin<GoogleSignInPlugin>("GoogleSignIn");
/** iPhone (ios/App/App/SignInPlugin.swift). */
interface IosSignInPlugin {
  google(): Promise<{ idToken: string }>;
  apple(): Promise<{ idToken: string; rawNonce: string; code?: string }>;
  signOut(): Promise<void>;
}
const IosSignIn = registerPlugin<IosSignInPlugin>("SignIn");

/** Marca no sessionStorage: o app saiu para o Google por redirecionamento e deve concluir ao voltar. */
export const REDIRECT_MARK = "wordquest.googleRedirect";

const native = () => Capacitor.isNativePlatform();
const auth = () => firebaseAuth(firebaseApp());

function infoOf(user: User | null | undefined): GoogleInfo | undefined {
  const g = user?.providerData.find((p) => p.providerId === "google.com");
  if (!g) return undefined;
  return {
    ...(g.email ? { email: g.email } : {}),
    ...(g.displayName ? { name: g.displayName } : {}),
  };
}

function appleOf(user: User | null | undefined): AppleInfo | undefined {
  const a = user?.providerData.find((p) => p.providerId === "apple.com");
  if (!a) return undefined;
  return a.email ? { email: a.email } : {};
}

function accountOf(user: User): AccountInfo {
  const google = infoOf(user);
  const apple = appleOf(user);
  return { ...(google ? { google } : {}), ...(apple ? { apple } : {}) };
}

/** Conta depois de ligar/entrar: o provedor usado sempre consta, mesmo sem e-mail. */
const linkedAs = (user: User, provider: Provider) => ({
  uid: user.uid,
  [provider]: {},
  ...accountOf(user),
});

const CANCEL = new Set([
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/user-cancelled",
  "cancelled",
]);
const OFFLINE = new Set(["auth/network-request-failed", "offline"]);
const codeOf = (e: unknown) =>
  typeof e === "object" && e && "code" in e
    ? String((e as { code: unknown }).code)
    : e instanceof Error
      ? e.message
      : "unknown";

/** Traduz uma falha do Firebase/plugin num resultado; `credential` vem do conflito. */
export function outcomeOf(
  e: unknown,
  credential?: OAuthCredential | null,
): LinkOutcome {
  const code = codeOf(e);
  if (CANCEL.has(code)) return { kind: "cancelled" };
  if (OFFLINE.has(code)) return { kind: "offline" };
  if (code === "auth/credential-already-in-use" && credential)
    return { kind: "conflict", credential };
  if (code === "auth/email-already-in-use") return { kind: "emailInUse" };
  return { kind: "error", code };
}

/** Credencial do Google pelo Credential Manager (Android) ou pelo SDK do Google (iPhone). */
async function nativeCredential(): Promise<OAuthCredential> {
  const { idToken } = isIos()
    ? await IosSignIn.google()
    : await NativeGoogle.idToken({ serverClientId: googleWebClientId });
  return GoogleAuthProvider.credential(idToken);
}

function provider() {
  const p = new GoogleAuthProvider();
  // Sempre deixa escolher a conta (troca de conta Google sem sair do navegador).
  p.setCustomParameters({ prompt: "select_account" });
  return p;
}

/** O usuário atual (cria a conta anônima se ainda não há nenhuma, como o resto do jogo). */
async function currentUser(): Promise<User> {
  await firebaseUid();
  const u = auth().currentUser;
  if (!u) throw Object.assign(new Error("sem usuário"), { code: "no-user" });
  return u;
}

/**
 * Liga a conta Google ao jogador atual (mesmo uid). Se a conta Google já pertence a outro jogador,
 * devolve `conflict` com a credencial — nada é trocado nem juntado aqui.
 */
export async function linkGoogle(): Promise<LinkOutcome> {
  let user: User;
  try {
    user = await currentUser();
  } catch (e) {
    return outcomeOf(e);
  }
  if (infoOf(user)) return { kind: "linked", ...linkedAs(user, "google") };
  if (native()) {
    let credential: OAuthCredential;
    try {
      credential = await nativeCredential();
    } catch (e) {
      return outcomeOf(e);
    }
    try {
      const res = await linkWithCredential(user, credential);
      return { kind: "linked", ...linkedAs(res.user, "google") };
    } catch (e) {
      return outcomeOf(e, credential);
    }
  }
  try {
    const res = await linkWithPopup(user, provider());
    return { kind: "linked", ...linkedAs(res.user, "google") };
  } catch (e) {
    if (codeOf(e) === "auth/popup-blocked") {
      try {
        sessionStorage.setItem(REDIRECT_MARK, "link");
        await linkWithRedirect(user, provider());
        return { kind: "redirecting" };
      } catch (e2) {
        sessionStorage.removeItem(REDIRECT_MARK);
        return outcomeOf(e2);
      }
    }
    return outcomeOf(
      e,
      GoogleAuthProvider.credentialFromError(e as never) ?? undefined,
    );
  }
}

/** Credencial nova da Apple (abre a folha da Apple no iPhone). */
async function appleCredential(): Promise<OAuthCredential> {
  const { idToken, rawNonce } = await IosSignIn.apple();
  return askBack(
    new OAuthProvider("apple.com").credential({ idToken, rawNonce }),
  );
}

/**
 * O token da Apple só vale uma vez. Com `returnIdpCredential`, o Firebase devolve outra credencial
 * junto do erro de conta já usada; o SDK só pede isso no login por popup, então entra aqui.
 */
export function askBack(credential: OAuthCredential): OAuthCredential {
  const c = credential as unknown as { buildRequest?: () => object };
  const build = c.buildRequest;
  if (build)
    c.buildRequest = () => ({
      ...build.call(credential),
      returnIdpCredential: true,
    });
  return credential;
}

/** Liga a conta Apple ao jogador atual (iPhone). Mesmas regras do `linkGoogle`. */
export async function linkApple(): Promise<LinkOutcome> {
  try {
    const user = await currentUser();
    if (appleOf(user)) return { kind: "linked", ...linkedAs(user, "apple") };
    try {
      const res = await linkWithCredential(user, await appleCredential());
      return { kind: "linked", ...linkedAs(res.user, "apple") };
    } catch (e) {
      if (codeOf(e) !== "auth/credential-already-in-use") throw e;
      // Sem a credencial devolvida, pede outra à Apple (a folha abre de novo).
      const credential =
        OAuthProvider.credentialFromError(e as never) ??
        (await appleCredential());
      return { kind: "conflict", credential };
    }
  } catch (e) {
    return outcomeOf(e);
  }
}

/**
 * Usuário que o `peekAccount` já conferiu com uma credencial da Apple. Como ela não serve outra vez,
 * `enterAccount` entra com ele.
 */
let peekedApple: { credential: OAuthCredential; user: User } | undefined;

/** Conclui a ligação que saiu por redirecionamento (web). `undefined` se não havia nenhuma. */
export async function finishRedirect(): Promise<LinkOutcome | undefined> {
  if (sessionStorage.getItem(REDIRECT_MARK) === null) return undefined;
  sessionStorage.removeItem(REDIRECT_MARK);
  try {
    await firebaseUid();
    const res = await getRedirectResult(auth());
    if (!res) return { kind: "cancelled" };
    return { kind: "linked", ...linkedAs(res.user, "google") };
  } catch (e) {
    return outcomeOf(
      e,
      GoogleAuthProvider.credentialFromError(e as never) ?? undefined,
    );
  }
}

/**
 * Descobre de quem é a conta do conflito sem sair da conta atual: entra nela num app
 * secundário do Firebase, só em memória (o Firebase confere a credencial), lê o resumo e sai.
 */
export async function peekAccount(
  credential: OAuthCredential,
): Promise<{ uid: string; summary?: AccountSummary } & AccountInfo> {
  const app = initializeApp(firebaseConfig, `peek-${Date.now()}`);
  try {
    const peekAuth: Auth = initializeAuth(app, {
      persistence: inMemoryPersistence,
    });
    const res = await signInWithCredential(peekAuth, credential);
    const uid = res.user.uid;
    const account = accountOf(res.user);
    let summary: AccountSummary | undefined;
    try {
      const db = getDatabase(app);
      const [profile, progress] = await Promise.all([
        get(ref(db, `profiles/${uid}`)),
        get(ref(db, `progress/${uid}`)),
      ]);
      summary = summaryOf(profile.val(), fromNode(progress.val()));
    } catch {
      summary = undefined; // sem o resumo, a escolha continua possível (identidade já provada)
    }
    if (credential.providerId === "apple.com")
      peekedApple = { credential, user: res.user };
    else await signOut(peekAuth).catch(() => {});
    return { uid, ...account, ...(summary ? { summary } : {}) };
  } finally {
    await deleteApp(app).catch(() => {});
  }
}

export function summaryOf(
  profile: unknown,
  progress: ProgressSave | undefined,
): AccountSummary {
  const p = (typeof profile === "object" && profile ? profile : {}) as Record<
    string,
    unknown
  >;
  const words = Object.values(progress?.wordsFound ?? {}).reduce(
    (a, l) => a + l.length,
    0,
  );
  return {
    ...(typeof p.name === "string" ? { name: p.name } : {}),
    ...(typeof p.avatar === "string" ? { avatar: p.avatar } : {}),
    ...(typeof p.tier === "string" ? { tier: p.tier } : {}),
    levels: Object.keys(progress?.stars ?? {}).length,
    words: words || (typeof p.words === "number" ? p.words : 0),
  };
}

/**
 * Traz a conta Google para o jogador ATUAL (escolha do jogador no conflito, só quando o outro perfil
 * tem menos progresso): entra no outro perfil num app secundário só em memória (o Firebase confere a
 * credencial — é a prova de que o jogador é dono da conta Google), solta o Google dele, apaga o
 * e-mail/nome que vieram do Google (senão o Firebase recusa a mesma conta em outro uid) e liga ao uid
 * atual. O outro perfil continua existindo, sem conta. Se ligar aqui falhar, devolve o Google a ele.
 */
export async function moveGoogleHere(
  credential: OAuthCredential,
): Promise<{ uid: string } & AccountInfo> {
  const me = await currentUser();
  const app = initializeApp(firebaseConfig, `move-${Date.now()}`);
  try {
    const otherAuth: Auth = initializeAuth(app, {
      persistence: inMemoryPersistence,
    });
    const other = (await signInWithCredential(otherAuth, credential)).user;
    if (other.uid === me.uid) return linkedAs(other, "google");
    await unlink(other, "google.com");
    await clearGoogleIdentity(await other.getIdToken(true));
    try {
      const res = await linkWithCredential(me, credential);
      return linkedAs(res.user, "google");
    } catch (e) {
      await linkWithCredential(other, credential).catch(() => {});
      throw e;
    }
  } finally {
    await deleteApp(app).catch(() => {});
  }
}

/** Apaga e-mail, nome e foto que o Google deixou na conta (não há função no SDK para o e-mail). */
async function clearGoogleIdentity(idToken: string): Promise<void> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${firebaseConfig.apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idToken,
        deleteAttribute: ["EMAIL", "DISPLAY_NAME", "PHOTO_URL"],
      }),
    },
  );
  if (!res.ok)
    throw Object.assign(new Error("não limpou"), { code: "clear-identity" });
}

/** Entra na conta da credencial NESTE aparelho (troca confirmada pelo jogador). */
export async function enterAccount(
  credential: OAuthCredential,
): Promise<{ uid: string } & AccountInfo> {
  const apple = credential.providerId === "apple.com";
  if (apple && peekedApple?.credential === credential)
    await updateCurrentUser(auth(), peekedApple.user);
  else await signInWithCredential(auth(), credential);
  peekedApple = undefined;
  const user = auth().currentUser;
  if (!user) throw Object.assign(new Error("sem usuário"), { code: "no-user" });
  resetFirebaseUid(user.uid);
  return linkedAs(user, apple ? "apple" : "google");
}

/** Conta em que o aparelho está agora (sem criar conta). */
export async function sessionNow(): Promise<
  ({ uid: string } & AccountInfo) | undefined
> {
  const a = auth();
  await a.authStateReady();
  const u = a.currentUser;
  if (!u) return undefined;
  return { uid: u.uid, ...accountOf(u) };
}

/** Sai da conta (web). O próximo uso online cria um visitante novo. */
export async function signOutAccount(): Promise<void> {
  await signOut(auth());
  resetFirebaseUid(undefined);
  if (native())
    await (isIos() ? IosSignIn : NativeGoogle).signOut().catch(() => {});
}

/**
 * Exclui a conta em que o aparelho está: os dados no servidor e a própria conta (Function
 * `deleteAccount`). Quem nunca jogou online não tem conta e nada é chamado. No iPhone, quem entrou
 * com a Apple confirma na folha dela: é de lá que sai o código para cancelar o acesso do jogo.
 */
export async function deleteAccount(): Promise<void> {
  const a = auth();
  await a.authStateReady();
  const user = a.currentUser;
  if (user) {
    if (isIos() && appleOf(user)) await revokeApple(user);
    await httpsCallable<{ confirm: true }, { ok: true }>(
      getFunctions(firebaseApp(), "us-central1"),
      "deleteAccount",
      { timeout: 300_000 },
    )({ confirm: true });
  }
  await signOutAccount();
}

/**
 * Tira o WordQuest de "Iniciar sessão com a Apple" do jogador (exigência da App Store ao excluir a
 * conta). É o pedido que o SDK do Firebase para iOS faz; o da web só aceita outro tipo de token.
 * Desistir na folha da Apple desiste da exclusão; qualquer outra falha não a impede.
 */
async function revokeApple(user: User): Promise<void> {
  try {
    const { code } = await IosSignIn.apple();
    if (!code)
      throw Object.assign(new Error("sem código"), { code: "no-code" });
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${firebaseConfig.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: "apple.com",
          tokenType: "3", // código de autorização
          token: code,
          idToken: await user.getIdToken(),
        }),
      },
    );
    if (!res.ok)
      throw Object.assign(new Error("recusado"), { code: `http${res.status}` });
  } catch (e) {
    if (CANCEL.has(codeOf(e))) throw e;
    track("apple_revoke_error", { code: codeOf(e).slice(0, 40) });
  }
}

/**
 * Cópia de segurança no servidor, na conta ATUAL (`backups/{uid}`: só o dono grava, ninguém lê pelo
 * app; restaurar é pelo suporte). Lança erro se não gravou.
 */
export async function writeServerBackup(
  uid: string,
  player: Player,
  reason: string,
): Promise<void> {
  const u = auth().currentUser;
  if (!u || u.uid !== uid)
    throw Object.assign(new Error("conta diferente"), { code: "wrong-user" });
  const db = getDatabase(firebaseApp());
  const node = push(ref(db, `backups/${uid}`));
  await set(node, {
    v: 1,
    at: Date.now(),
    reason: reason.slice(0, 20),
    data: JSON.stringify(player),
  });
}

/** Lê o progresso da conta (sem gravar). */
export async function readProgress(
  uid: string,
): Promise<ProgressSave | undefined> {
  const snap = await get(ref(getDatabase(firebaseApp()), `progress/${uid}`));
  return fromNode(snap.val());
}

/**
 * Junta o progresso do aparelho com o da conta numa transação: o que está no banco nunca perde
 * nada (maior/união) e o aparelho recebe o resultado. Devolve o progresso gravado.
 */
export async function syncProgress(
  uid: string,
  local: () => Player,
): Promise<ProgressSave> {
  const u = auth().currentUser;
  if (!u || u.uid !== uid)
    throw Object.assign(new Error("conta diferente"), { code: "wrong-user" });
  const db = getDatabase(firebaseApp());
  const res = await runTransaction(ref(db, `progress/${uid}`), (current) => {
    const remote = fromNode(current);
    const merged = remote ? mergeProgress(local(), remote) : local();
    return toNode(toProgress(merged), Date.now());
  });
  if (!res.committed)
    throw Object.assign(new Error("não gravou"), { code: "aborted" });
  const saved = fromNode(res.snapshot.val());
  if (!saved) throw Object.assign(new Error("formato"), { code: "format" });
  return saved;
}
