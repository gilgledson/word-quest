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
