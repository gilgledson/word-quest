/**
 * Progresso do jogador no build da GamePix: no localStorage, numa chave fixa, porque o SDK deles
 * sincroniza só o localStorage (IndexedDB não) e só lê chaves pedidas pelo nome (`getItem`).
 * Módulo leve, sem dependências: o repositório o importa em todos os builds.
 */
import type { Player } from "./repository";

export const GAMEPIX_SAVE_KEY = "wordquest.player";

export const gamepixStore = {
  async load(): Promise<Player | undefined> {
    try {
      const raw = localStorage.getItem(GAMEPIX_SAVE_KEY);
      return raw ? (JSON.parse(raw) as Player) : undefined;
    } catch {
      return undefined;
    }
  },
  async save(player: Player) {
    try {
      localStorage.setItem(GAMEPIX_SAVE_KEY, JSON.stringify(player));
    } catch {
      /* Sem espaço ou sem localStorage: segue o jogo (o progresso fica só na memória). */
    }
  },
};
