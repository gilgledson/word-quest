/**
 * Progresso do jogador no armazenamento da Playgama (`bridge.storage`; nuvem quando a plataforma
 * tem). Módulo leve, sem dependências, porque o repositório o importa em todos os builds; só é
 * usado no build da Playgama, depois de `initPlaygama()` (src/services/playgama.ts).
 */
import type { Player } from "./repository";

interface BridgeStorage {
  get(key: string, tryParseJson?: boolean): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}
const storage = () =>
  (globalThis as unknown as { bridge?: { storage: BridgeStorage } }).bridge
    ?.storage;

let ready = false;
/** O SDK terminou de inicializar (ou voltou ao começo, nos testes). */
export function setPlaygamaStoreReady(on: boolean) {
  ready = on;
}

const SAVE_KEY = "player";
export const playgamaStore = {
  async load(): Promise<Player | undefined> {
    const s = storage();
    if (!ready || !s) return undefined;
    const raw = await s.get(SAVE_KEY, false);
    if (typeof raw !== "string" || !raw) return undefined;
    try {
      return JSON.parse(raw) as Player;
    } catch {
      return undefined;
    }
  },
  async save(player: Player) {
    const s = storage();
    if (!ready || !s) return;
    await s.set(SAVE_KEY, JSON.stringify(player));
  },
};
