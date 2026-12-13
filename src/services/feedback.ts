/**
 * Caixa de sugestões: um canal direto com o jogador. Para os jogadores fiéis (já venceram várias
 * partidas e voltaram ao jogo em outro dia), a tela inicial pergunta uma vez o que falta no jogo; se
 * a pessoa disser "Agora não", pergunta de novo só depois de `FEEDBACK_GAP_DAYS` dias, no máximo
 * `FEEDBACK_MAX_ASKS` vezes. Nos Ajustes, "Enviar sugestão" fica sempre à mão.
 *
 * O texto vai para `feedback/{uid}/{dia}` no Realtime Database (um por dia por jogador; só o dono
 * grava e ninguém lê pelo app). Para ler: console do Firebase → Realtime Database → feedback.
 */
import { Capacitor } from "@capacitor/core";
import { levels, today } from "../data/catalog";
import { lang } from "../i18n";
import { onlineConfigured } from "./firebaseConfig";
import { bundleVersion } from "./liveUpdate";
import type { Player } from "./repository";
import { playDays } from "./review";

/** Vitórias (fases da Aventura + duelos) para o jogador contar como fiel. */
export const FEEDBACK_MIN_WINS = 10;
/** Dias diferentes em que jogou (ver `playDays`). */
export const FEEDBACK_MIN_DAYS = 2;
export const FEEDBACK_MAX_ASKS = 2;
export const FEEDBACK_GAP_DAYS = 30;
/** Tamanho do texto (igual à regra do banco). */
export const FEEDBACK_MIN_CHARS = 5;
export const FEEDBACK_MAX_CHARS = 1000;
const DAY = 86_400_000;

export const feedbackAvailable = () => onlineConfigured;

/** Fases da Aventura vencidas e duelos vencidos. */
export function winsOf(p: Player) {
  const lv = levels.filter((l) => (p.stars[l.id] ?? 0) > 0).length;
  const duels = Object.values(p.duels).filter((r) => r === "win").length;
  return { levels: lv, duels, total: lv + duels };
}

/** Jogador fiel: já venceu bastante e voltou ao jogo em outro dia. */
export const isLoyal = (p: Player) =>
  winsOf(p).total >= FEEDBACK_MIN_WINS && playDays(p) >= FEEDBACK_MIN_DAYS;

/** Se a tela inicial deve pedir a opinião agora (quem chama garante que nenhuma outra janela está aberta). */
export function feedbackDue(p: Player, now = Date.now()) {
  if (!feedbackAvailable() || !p.tutorialDone) return false;
  if (p.feedbackSent) return false;
  const asks = p.feedbackAsks ?? [];
  if (asks.length >= FEEDBACK_MAX_ASKS) return false;
  const last = asks.at(-1);
  if (last && now - Date.parse(last) < FEEDBACK_GAP_DAYS * DAY) return false;
  return isLoyal(p);
}

/** Já mandou uma sugestão hoje (o banco aceita uma por dia). */
export const sentToday = (p: Player, day = today()) =>
  p.feedbackSent?.slice(0, 10) === day;

export type FeedbackSource = "home" | "settings";

export interface FeedbackRow {
  text: string;
  source: FeedbackSource;
  lang: string;
  version: string;
  platform: string;
  levels: number;
  duelWins: number;
  days: number;
}

/** O que vai junto do texto: só o contexto do jogo, nada que identifique a pessoa. */
export function feedbackRow(
  p: Player,
  text: string,
  source: FeedbackSource,
): FeedbackRow {
  const w = winsOf(p);
  return {
    text: text.trim().slice(0, FEEDBACK_MAX_CHARS),
    source,
    lang: lang(),
    version: String(bundleVersion()).slice(0, 40),
    platform: Capacitor.getPlatform(),
    levels: w.levels,
    duelWins: w.duels,
    days: playDays(p),
  };
}

type Sender = (day: string, row: FeedbackRow) => Promise<void>;
let sender: Sender | undefined;
/** Só para testes: troca o envio por um de mentira. */
export const setFeedbackSender = (fake: Sender | undefined) => {
  sender = fake;
};

/** Grava a sugestão no servidor; rejeita sem conexão ou se a regra recusar. */
export async function sendFeedback(row: FeedbackRow, day = today()) {
  if (sender) return sender(day, row);
  const [
    { getDatabase, ref, serverTimestamp, set },
    { firebaseApp },
    { firebaseUid },
  ] = await Promise.all([
    import("firebase/database"),
    import("./firebaseApp"),
    import("./firebaseUser"),
  ]);
  const uid = await firebaseUid();
  await set(ref(getDatabase(firebaseApp()), `feedback/${uid}/${day}`), {
    ...row,
    at: serverTimestamp(),
  });
}
