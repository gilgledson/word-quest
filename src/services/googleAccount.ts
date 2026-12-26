/**
 * Conta Google ligada ao jogador (plano: docs/planos/login-google.md). Só este módulo fala com o
 * Firebase Auth/Database para isso e ele só é baixado quando o jogador usa a conta (import dinâmico
 * em services/accountFlow).
 *
 * - A identidade do jogador continua sendo o uid do Firebase: ligar o Google (`linkWithCredential`)
 *   mantém o uid, então liga, amigos, duelos e compras ficam onde estão.
 * - Quem prova a conta Google é o próprio Firebase Auth (confere o token do Google no servidor dele);
 *   o app nunca aceita um uid vindo de fora.
 * - Web: popup a partir do toque; popup bloqueado → redirecionamento. Android: Credential Manager
 *   nativo (plugin GoogleSignIn) devolve um ID token do Google — nada de OAuth dentro da WebView.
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
  signInWithCredential,
  signOut,
  unlink,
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
import { firebaseApp } from "./firebaseApp";
import { firebaseAuth } from "./firebaseAuth";
import { firebaseConfig, googleWebClientId } from "./firebaseConfig";
import { firebaseUid, resetFirebaseUid } from "./firebaseUser";
import {
  fromNode,
  mergeProgress,
  toNode,
  toProgress,
  type ProgressSave,
} from "../game/progressSync";
import type { Player } from "./repository";

export interface GoogleInfo {
  email?: string;
  name?: string;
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
  | { kind: "linked"; uid: string; google: GoogleInfo }
  | { kind: "cancelled" }
  | { kind: "offline" }
  | { kind: "redirecting" }
  | { kind: "conflict"; credential: OAuthCredential; google: GoogleInfo }
  | { kind: "error"; code: string };

interface GoogleSignInPlugin {
  idToken(options: { serverClientId: string }): Promise<{ idToken: string }>;
  signOut(): Promise<void>;
}
const NativeGoogle = registerPlugin<GoogleSignInPlugin>("GoogleSignIn");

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
    return { kind: "conflict", credential, google: {} };
  return { kind: "error", code };
}

/** Credencial do Google pelo Credential Manager (Android). */
async function nativeCredential(): Promise<OAuthCredential> {
  const { idToken } = await NativeGoogle.idToken({
    serverClientId: googleWebClientId,
  });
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
  const existing = infoOf(user);
  if (existing) return { kind: "linked", uid: user.uid, google: existing };
  if (native()) {
    let credential: OAuthCredential;
    try {
      credential = await nativeCredential();
    } catch (e) {
      return outcomeOf(e);
    }
    try {
      const res = await linkWithCredential(user, credential);
      return {
        kind: "linked",
        uid: res.user.uid,
        google: infoOf(res.user) ?? {},
      };
    } catch (e) {
      return outcomeOf(e, credential);
    }
  }
  try {
    const res = await linkWithPopup(user, provider());
    return {
      kind: "linked",
      uid: res.user.uid,
      google: infoOf(res.user) ?? {},
    };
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

/** Conclui a ligação que saiu por redirecionamento (web). `undefined` se não havia nenhuma. */
export async function finishRedirect(): Promise<LinkOutcome | undefined> {
  if (sessionStorage.getItem(REDIRECT_MARK) === null) return undefined;
  sessionStorage.removeItem(REDIRECT_MARK);
  try {
    await firebaseUid();
    const res = await getRedirectResult(auth());
    if (!res) return { kind: "cancelled" };
    return {
      kind: "linked",
      uid: res.user.uid,
      google: infoOf(res.user) ?? {},
    };
  } catch (e) {
    return outcomeOf(
      e,
      GoogleAuthProvider.credentialFromError(e as never) ?? undefined,
    );
  }
}

/**
 * Descobre de quem é a conta Google do conflito sem sair da conta atual: entra nela num app
 * secundário do Firebase, só em memória (o Firebase confere a credencial), lê o resumo e sai.
 */
export async function peekAccount(
  credential: OAuthCredential,
): Promise<{ uid: string; google: GoogleInfo; summary?: AccountSummary }> {
  const app = initializeApp(firebaseConfig, `peek-${Date.now()}`);
  try {
    const peekAuth: Auth = initializeAuth(app, {
      persistence: inMemoryPersistence,
    });
    const res = await signInWithCredential(peekAuth, credential);
    const uid = res.user.uid;
    const google = infoOf(res.user) ?? {};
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
    await signOut(peekAuth).catch(() => {});
    return { uid, google, ...(summary ? { summary } : {}) };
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
): Promise<{ uid: string; google: GoogleInfo }> {
  const me = await currentUser();
  const app = initializeApp(firebaseConfig, `move-${Date.now()}`);
  try {
    const otherAuth: Auth = initializeAuth(app, {
      persistence: inMemoryPersistence,
    });
    const other = (await signInWithCredential(otherAuth, credential)).user;
    if (other.uid === me.uid)
      return { uid: me.uid, google: infoOf(other) ?? {} };
    await unlink(other, "google.com");
    await clearGoogleIdentity(await other.getIdToken(true));
    try {
      const res = await linkWithCredential(me, credential);
      return { uid: res.user.uid, google: infoOf(res.user) ?? {} };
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
): Promise<{ uid: string; google: GoogleInfo }> {
  const res = await signInWithCredential(auth(), credential);
  resetFirebaseUid(res.user.uid);
  return { uid: res.user.uid, google: infoOf(res.user) ?? {} };
}

/** Conta em que o aparelho está agora (sem criar conta). */
export async function sessionNow(): Promise<
  { uid: string; google?: GoogleInfo } | undefined
> {
  const a = auth();
  await a.authStateReady();
  const u = a.currentUser;
  if (!u) return undefined;
  const google = infoOf(u);
  return { uid: u.uid, ...(google ? { google } : {}) };
}

/** Sai da conta (web). O próximo uso online cria um visitante novo. */
export async function signOutAccount(): Promise<void> {
  await signOut(auth());
  resetFirebaseUid(undefined);
  if (native()) await NativeGoogle.signOut().catch(() => {});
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
