/**
 * Liga a conta do jogo ao jogador do Play Games, uma vez por abertura do app (ver
 * services/firebaseUser). Quando o aparelho passa para a conta de maior progresso do mesmo jogador,
 * ajusta o jogador guardado (game/accountSwitch) e recarrega o app, para a liga, os amigos e os
 * duelos começarem de novo já com a conta nova.
 */
import { afterAccountSwitch } from "../game/accountSwitch";
import { usePlayer } from "../stores/player";
import { onlineConfigured } from "./firebaseConfig";
import { playServerCode } from "./playGames";
import { repository } from "./repository";
import { track } from "./telemetry";

let running: Promise<void> | undefined;

export function linkAccountOnce(): Promise<void> {
  if (!onlineConfigured) return Promise.resolve();
  running ??= (async () => {
    const code = await playServerCode();
    if (!code) return;
    // O Firebase só é baixado aqui (quem não usa o Play Games não paga por ele na abertura).
    const { linkPlayGames } = await import("./firebaseUser");
    const moved = await linkPlayGames(code);
    if (!moved) {
      track("play_linked");
      return;
    }
    track("account_switched", { tier: moved.tier });
    const next = afterAccountSwitch(usePlayer.getState().player, moved);
    usePlayer.getState().update(() => next);
    await repository.save(next);
    window.location.reload();
  })().catch((e: unknown) => {
    // Sem internet ou sem a configuração: tenta de novo na próxima abertura.
    if (import.meta.env.DEV) console.warn("conta: ligação falhou", e);
  });
  return running;
}
