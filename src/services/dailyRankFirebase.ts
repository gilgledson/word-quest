/**
 * Ranking do desafio diário no Firebase: o mesmo login do duelo ao vivo, as Functions `dailyStart`
 * e `dailyFinish` (o app não escreve no ranking) e o Realtime Database para ler as linhas do dia e
 * o resultado do fechamento.
 */
import {
  get,
  getDatabase,
  limitToLast,
  orderByChild,
  query,
  ref,
  startAt,
} from "firebase/database";
import { getFunctions, httpsCallable } from "firebase/functions";
import { rankDay, type DailyResult } from "../../functions/dailyRank.js";
import type { PracticeReason } from "../game/dailyRank";
import {
  DailyRankRefused,
  type DailyFinishInput,
  type DailyRankBackend,
  type DailyRankEntry,
} from "./dailyRank";
import { firebaseApp } from "./firebaseApp";
import { firebaseUid } from "./firebaseUser";

const REASONS: PracticeReason[] = [
  "closed",
  "not_started",
  "already",
  "score",
  "too_fast",
];

const entriesOf = (val: unknown): DailyRankEntry[] =>
  rankDay(
    Object.entries((val ?? {}) as Record<string, Omit<DailyRankEntry, "uid">>)
      .filter(([, r]) => typeof r?.score === "number")
      .map(([uid, r]) => ({ ...r, uid })),
  );

export function firebaseDailyRank(): DailyRankBackend {
  const app = firebaseApp();
  const db = getDatabase(app);
  const fns = getFunctions(app, "us-central1");
  const startCall = httpsCallable<
    { lang: string; date: string },
    { ranked: boolean }
  >(fns, "dailyStart");
  const finishCall = httpsCallable<
    DailyFinishInput & { lang: string; date: string },
    { rank: number; size: number }
  >(fns, "dailyFinish");
  const dayRef = (lang: string, date: string) =>
    ref(db, `dailyRank/${lang}/${date}`);
  return {
    uid: firebaseUid,
    async start(lang, date) {
      await firebaseUid();
      return (await startCall({ lang, date })).data;
    },
    async finish(lang, date, input) {
      await firebaseUid();
      try {
        return (await finishCall({ ...input, lang, date })).data;
      } catch (e) {
        // Recusa do servidor (failed-precondition, com o motivo): a partida vira treino.
        const reason = (e as { details?: { reason?: string } }).details
          ?.reason as PracticeReason | undefined;
        if (reason && REASONS.includes(reason))
          throw new DailyRankRefused(reason);
        throw e;
      }
    },
    async top(lang, date, n) {
      await firebaseUid();
      const snap = await get(
        query(dayRef(lang, date), orderByChild("score"), limitToLast(n)),
      );
      return entriesOf(snap.val()).slice(0, n);
    },
    async atLeast(lang, date, score) {
      await firebaseUid();
      const snap = await get(
        query(dayRef(lang, date), orderByChild("score"), startAt(score)),
      );
      return entriesOf(snap.val());
    },
    async count(lang, date) {
      await firebaseUid();
      const v = (await get(ref(db, `dailyRankCount/${lang}/${date}`))).val();
      return typeof v === "number" ? v : 0;
    },
    async result(lang, date) {
      const uid = await firebaseUid();
      return ((
        await get(ref(db, `dailyRankResult/${lang}/${date}/${uid}`))
      ).val() ?? null) as DailyResult | null;
    },
  };
}
