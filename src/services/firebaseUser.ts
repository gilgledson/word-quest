/**
 * Quem é o jogador no Firebase (liga, duelo ao vivo, amigos, desafios, perfil público).
 *
 * Na primeira vez o aparelho cria uma conta anônima. Com o Play Games conectado, a conta é ligada
 * ao jogador do Play Games (Function `playLink`): num celular novo ou depois de reinstalar, ele
 * volta para a mesma conta. Se já havia outra conta dele, fica a de maior progresso.
 */
import { signInAnonymously, signInWithCustomToken } from "firebase/auth";
import { getFunctions, httpsCallable } from "firebase/functions";
import type { Tier } from "../game/league";
import { firebaseApp } from "./firebaseApp";
import { firebaseAuth } from "./firebaseAuth";

let me: Promise<string> | undefined;

/** uid do jogador: o da conta já usada neste aparelho; na primeira vez, cria uma anônima. */
export function firebaseUid(): Promise<string> {
  me ??= (async () => {
    const auth = firebaseAuth(firebaseApp());
    await auth.authStateReady();
    // Com uma conta já em uso (anônima ou a ligada ao Play Games), é ela. `signInAnonymously` com a
    // conta ligada criaria um jogador novo.
    return auth.currentUser?.uid ?? (await signInAnonymously(auth)).user.uid;
  })().catch((e: unknown) => {
    me = undefined;
    throw e;
  });
  return me;
}

/**
 * A conta do aparelho mudou por fora de `firebaseUid` (entrou noutra conta Google ou saiu): o próximo
 * pedido usa a conta nova (`uid`) ou, sem conta, cria um visitante.
 */
export function resetFirebaseUid(uid: string | undefined) {
  me = uid ? Promise.resolve(uid) : undefined;
}

/** Liga desta semana da conta para onde o aparelho passou (para seguir dali). */
export interface LinkedLeague {
  week: string;
  tier: Tier;
  group: string;
  xp: number;
}
interface PlayLinkReply {
  uid: string;
  token?: string;
  /** O Play Games deste celular é de outro jogador e esta conta tem Google: nada foi trocado. */
  conflict?: boolean;
  tier?: Tier;
  league?: LinkedLeague | null;
}
/** O aparelho passou para outra conta (a de maior progresso do mesmo jogador do Play Games). */
export interface AccountSwitch {
  from: string;
  to: string;
  tier: Tier;
  league?: LinkedLeague;
}

/**
 * Liga a conta deste aparelho ao jogador do Play Games (`code`: código de servidor do Play Games).
 * Quando a conta que fica é outra, entra nela e devolve a troca; `"conflict"` quando o Play Games é
 * de outro jogador e esta conta não pode ser trocada (tem conta Google ligada: `allowSwitch` falso);
 * senão, `undefined` (ligada a esta conta).
 */
export async function linkPlayGames(
  code: string,
  opts: { allowSwitch: boolean } = { allowSwitch: true },
): Promise<AccountSwitch | "conflict" | undefined> {
  const from = await firebaseUid();
  const app = firebaseApp();
  const call = httpsCallable<{ code: string }, PlayLinkReply>(
    getFunctions(app, "us-central1"),
    "playLink",
  );
  const { data } = await call({ code });
  if (data.conflict) return "conflict";
  if (!data.token || data.uid === from) return undefined;
  // Conta com Google nunca é trocada pelo Play Games (mesmo que um servidor antigo mande o token):
  // a troca só acontece pelo fluxo com confirmação (Perfil → Conta).
  if (!opts.allowSwitch) return "conflict";
  const signed = await signInWithCustomToken(firebaseAuth(app), data.token);
  me = Promise.resolve(signed.user.uid);
  return {
    from,
    to: signed.user.uid,
    tier: data.tier ?? "bronze",
    ...(data.league ? { league: data.league } : {}),
  };
}
