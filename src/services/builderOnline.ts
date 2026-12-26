/**
 * Duelo online do Construtor no aparelho: só LÊ a partida (`builderGames/{code}/public` e a própria
 * mão em `players/{uid}`) e chama as Functions para tudo que muda algo. Reenvio após queda de rede
 * usa o mesmo `moveId` (o servidor não aplica duas vezes).
 */
import { get, getDatabase, onValue, ref } from "firebase/database";
import { getFunctions, httpsCallable } from "firebase/functions";
import type {
  BuilderPublic,
  PresetId,
  Placement,
  Tile,
} from "../game/builder/types";
import { firebaseApp } from "./firebaseApp";
import { firebaseUid } from "./firebaseUser";

export interface BuilderMeta {
  code: string;
  lang: "pt" | "es" | "en" | "fr";
  preset: PresetId;
  status: "waiting" | "playing" | "finished" | "abandoned";
  host: { uid: string; name: string; avatar: string; frame?: string };
  guest?: { uid: string; name: string; avatar: string; frame?: string };
  invite?: { uid: string; name: string };
  endedBy?: string;
  deadline?: number | null;
}
export type PublicGame = BuilderPublic & { meta: BuilderMeta };
export interface SeatInfo {
  name: string;
  avatar: string;
  frame?: string;
}

const fns = () => getFunctions(firebaseApp(), "us-central1");
const call = <I, O>(name: string) => httpsCallable<I, O>(fns(), name);

export const newId = () => {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
};

export async function findBuilderGame(
  lang: string,
  preset: PresetId,
  seat: SeatInfo,
) {
  await firebaseUid();
  const { data } = await call<object, { code: string; joined: boolean }>(
    "builderFind",
  )({ lang, preset, seat });
  return data;
}
export async function inviteBuilderGame(
  lang: string,
  preset: PresetId,
  seat: SeatInfo,
  invite: { uid: string; name: string },
) {
  await firebaseUid();
  const { data } = await call<object, { code: string }>("builderCreate")({
    lang,
    preset,
    seat,
    invite,
  });
  return data.code;
}
export async function joinBuilderGame(code: string, seat: SeatInfo) {
  await firebaseUid();
  await call<object, unknown>("builderJoin")({ code, seat });
}
export async function cancelBuilderGame(
  code: string,
  lang?: string,
  preset?: string,
) {
  await firebaseUid();
  await call<object, unknown>("builderCancel")({ code, lang, preset });
}

export interface ActInput {
  code: string;
  type: "play" | "pass" | "exchange" | "resign";
  moveId: string;
  expectedRev: number;
  seq: number;
  placements?: Placement[];
  tileIds?: string[];
}
/** Erros de rede que valem reenviar (com o MESMO moveId). */
const RETRYABLE = ["unavailable", "deadline-exceeded", "internal", "aborted"];
export async function actBuilder(
  input: ActInput,
  tries = 3,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await firebaseUid();
  for (let i = 0; i < tries; i++) {
    try {
      await call<ActInput, unknown>("builderAct")(input);
      return { ok: true };
    } catch (e) {
      const code = String((e as { code?: string }).code ?? "").replace(
        "functions/",
        "",
      );
      const msg = String((e as Error).message ?? "");
      if (!RETRYABLE.includes(code) || i === tries - 1)
        return { ok: false, error: msg || code || "network" };
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  return { ok: false, error: "network" };
}
export async function claimBuilder(code: string, claimId: string) {
  await firebaseUid();
  const { data } = await call<
    object,
    { ok: true; coins: number; xp: number; outcome: string }
  >("builderClaim")({
    code,
    claimId,
  });
  return data;
}

/** Acompanha o que é público na partida (o servidor só deixa os dois jogadores lerem). */
export function watchBuilderPublic(
  code: string,
  cb: (g: PublicGame | null) => void,
) {
  const db = getDatabase(firebaseApp());
  return onValue(
    ref(db, `builderGames/${code}/public/json`),
    (snap) => cb(snap.exists() ? (JSON.parse(snap.val()) as PublicGame) : null),
    () => cb(null),
  );
}
/** A própria mão e a sequência de ações (só o dono lê). */
export function watchBuilderRack(
  code: string,
  uid: string,
  cb: (r: { rack: Tile[]; seq: number; index: number } | null) => void,
) {
  const db = getDatabase(firebaseApp());
  return onValue(
    ref(db, `builderGames/${code}/players/${uid}`),
    (snap) => {
      const v = snap.val();
      cb(
        v
          ? {
              rack: JSON.parse(v.rack) as Tile[],
              seq: v.seq ?? 0,
              index: v.index,
            }
          : null,
      );
    },
    () => cb(null),
  );
}
/** A sala (espelho) é do Construtor? (links antigos de /online/<código> levam à tela certa) */
export async function roomMode(code: string): Promise<string | null> {
  await firebaseUid();
  const db = getDatabase(firebaseApp());
  return (
    ((await get(ref(db, `rooms/${code}/mode`))).val() as string | null) ?? null
  );
}
