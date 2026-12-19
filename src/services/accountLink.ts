/**
 * Liga a conta do jogo ao jogador do Play Games, uma vez por abertura do app (ver
 * services/firebaseUser). Quando o aparelho passa para a conta de maior progresso do mesmo jogador,
 * guarda uma cópia do jogador (services/backups), ajusta o jogador guardado (game/accountSwitch) e
 * recarrega o app, para a liga, os amigos e os duelos começarem de novo já com a conta nova.
 *
 * Conta com Google ligada (Perfil → Conta) nunca é trocada aqui: se o Play Games do celular for de
 * outro jogador, o resultado é `"conflict"` e os Jogos salvos do Play Games não se misturam com ela.
 */
import { afterAccountSwitch } from "../game/accountSwitch";
import { usePlayer } from "../stores/player";
import { backupLocal } from "./backups";
import { onlineConfigured } from "./firebaseConfig";
import { playServerCode } from "./playGames";
import { repository } from "./repository";
import { track } from "./telemetry";

/**
 * - `owner`: o Play Games deste celular aponta para a conta do aparelho (pode juntar os Jogos salvos);
 * - `conflict`: aponta para outro jogador e a conta tem Google (não junta nem grava os Jogos salvos);
 * - `switched`: o aparelho passou para a outra conta (o app recarrega);
 * - `skipped`/`failed`: sem Play Games, sem servidor ou sem rede.
 */
export type PlayLinkResult =
  "owner" | "conflict" | "switched" | "skipped" | "failed";

let running: Promise<PlayLinkResult> | undefined;

export function linkAccountOnce(): Promise<PlayLinkResult> {
  if (!onlineConfigured) return Promise.resolve("skipped");
  running ??= (async (): Promise<PlayLinkResult> => {
    const code = await playServerCode();
    if (!code) return "skipped";
    // O Firebase só é baixado aqui (quem não usa o Play Games não paga por ele na abertura).
    const { linkPlayGames } = await import("./firebaseUser");
    const hasGoogle = !!usePlayer.getState().player.account?.google;
    const moved = await linkPlayGames(code, { allowSwitch: !hasGoogle });
    if (moved === "conflict") {
      track("play_link_conflict");
      return "conflict";
    }
    if (!moved) {
      track("play_linked");
      return "owner";
    }
    track("account_switched", { tier: moved.tier });
    const before = usePlayer.getState().player;
    await backupLocal(moved.from, before, "play_switch").catch(() => {});
    const next = afterAccountSwitch(before, moved);
    usePlayer.getState().update(() => next);
    await repository.save(next);
    window.location.reload();
    return "switched";
  })().catch((e: unknown): PlayLinkResult => {
    // Sem internet ou sem a configuração: tenta de novo na próxima abertura.
    if (import.meta.env.DEV) console.warn("conta: ligação falhou", e);
    return "failed";
  });
  return running;
}

/** Só para testes: esquece a ligação desta abertura. */
export function resetLinkForTests() {
  running = undefined;
}

/**
 * Pode juntar/gravar os Jogos salvos do Play Games? Sem conta Google: como sempre (sim). Com conta
 * Google: só quando o Play Games deste celular é dela (`owner`).
 */
export const playSaveAllowed = (hasGoogle: boolean, link: PlayLinkResult) =>
  !hasGoogle || link === "owner";
