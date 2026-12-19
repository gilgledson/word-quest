/**
 * Conta ligada ao Google Play Games (regras puras, testadas em src/tests/conta-play-games.test.ts).
 *
 * A liga, os amigos e os duelos ficam no uid do Firebase. Sem ligação, cada instalação cria um uid
 * anônimo novo e quem troca de celular ou reinstala vira outro jogador. Com a ligação, cada jogador
 * do Play Games tem um uid só (`playLinks/{playerId}`); quando aparecem duas contas dele, fica a de
 * maior progresso.
 */
import { TIERS } from "./league.js";

/**
 * Progresso de uma conta, do mais importante ao menos: liga (Bronze = 0 … Diamante = 4), XP da
 * semana, vitórias em duelo, palavras descobertas e amigos.
 * @param {{ tier?: string, weekXp?: number, duelWins?: number, words?: number, friends?: number }} p
 */
export function accountScore(p) {
  const tier = Math.max(0, TIERS.indexOf(p.tier ?? "bronze"));
  const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  return [tier, n(p.weekXp), n(p.duelWins), n(p.words), n(p.friends)];
}

/**
 * Qual conta fica: `linked` (a que já está ligada ao Play Games) ou `caller` (a deste aparelho).
 * No empate fica a ligada, para nenhum aparelho ficar trocando de conta.
 */
export function keepAccount(linked, caller) {
  const a = accountScore(linked);
  const b = accountScore(caller);
  for (let i = 0; i < a.length; i++) {
    if (b[i] > a[i]) return "caller";
    if (b[i] < a[i]) return "linked";
  }
  return "linked";
}

/**
 * O que o `playLink` faz quando o Play Games do celular já aponta para `linked` e o aparelho está
 * em `caller` (plano: docs/planos/login-google.md, seção 7):
 * - "link": grava `playLinks` para o aparelho (não havia ligação, ou já era a mesma conta);
 * - "conflict": a conta do aparelho tem Google ligado — nunca é trocada nem mesclada pelo Play Games;
 * - "keep-caller" / "switch": regra de sempre (fica a de maior progresso), só para contas sem Google.
 * @param {{ linked?: string | null, caller: string, callerHasGoogle: boolean, keep?: () => "linked" | "caller" }} p
 */
export function playLinkAction({ linked, caller, callerHasGoogle, keep }) {
  if (!linked || linked === caller) return "link";
  if (callerHasGoogle) return "conflict";
  return keep?.() === "caller" ? "keep-caller" : "switch";
}
