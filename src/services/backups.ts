/**
 * Cópias de segurança do jogador (plano: docs/planos/login-google.md, seção 4). Antes de trocar de
 * conta, sair ou substituir o progresso do aparelho, o jogador inteiro (com moedas e itens) é
 * copiado:
 * - no aparelho (tabela `backups` do IndexedDB, as últimas `LOCAL_BACKUPS_MAX`);
 * - no servidor, na conta que sai (`backups/{uid}`, só o dono grava; ninguém lê pelo app).
 * A cópia local da conta de destino é o que o aparelho usa quando volta a ela (moedas e itens são de
 * cada aparelho na 1ª versão): devolver os próprios dados, nunca juntar contas.
 */
import { backupStore, type Player } from "./repository";
import { track } from "./telemetry";

export const LOCAL_BACKUPS_MAX = 10;

/** Cópia solta do progresso (que é todo JSON). Chrome até 97 e Safari até 15.3 não têm structuredClone. */
function copyOf(player: Player): Player {
  if (typeof structuredClone === "function") return structuredClone(player);
  return JSON.parse(JSON.stringify(player)) as Player;
}

/** Guarda uma cópia no aparelho. Lança erro se não gravou (quem chama não segue sem a cópia). */
export async function backupLocal(
  uid: string,
  player: Player,
  reason: string,
  now = Date.now(),
): Promise<void> {
  await backupStore.add({
    uid,
    at: now,
    reason,
    data: copyOf(player),
  });
  track("backup_written", { where: "local", reason });
  const all = await backupStore.list();
  // Nunca apaga a cópia mais recente de cada conta (é a carteira daquela conta neste aparelho).
  const newestPerUid = new Set<number>();
  const seen = new Set<string>();
  for (const b of all)
    if (b.id !== undefined && !seen.has(b.uid)) {
      seen.add(b.uid);
      newestPerUid.add(b.id);
    }
  const extra = all
    .slice(LOCAL_BACKUPS_MAX)
    .filter((b) => b.id !== undefined && !newestPerUid.has(b.id))
    .map((b) => b.id as number);
  if (extra.length) await backupStore.delete(extra);
}

/** A cópia mais recente que este aparelho guardou da conta `uid`. */
export async function latestLocalBackup(
  uid: string,
): Promise<Player | undefined> {
  return (await backupStore.latestFor(uid))?.data;
}
