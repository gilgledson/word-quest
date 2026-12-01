/**
 * Roda o bot num Web Worker (aparelho) ou na própria thread, em pedaços, quando não há Worker
 * (testes). O bot recebe só a visão dele: tabuleiro, a própria mão e quantas peças há no saco.
 */
import {
  chooseBotAction,
  type BotAction,
  type BotView,
} from "../../game/builder/bot";
import type { DawgValidator } from "../../game/builder/dictionary";
import { seeded } from "../../game/builder/rng";

let worker: Worker | null = null;
let workerDict = "";
let nextId = 1;
const waiting = new Map<number, (a: BotAction) => void>();

function getWorker(dict: DawgValidator): Worker | null {
  if (typeof Worker === "undefined" || import.meta.env.MODE === "test")
    return null;
  try {
    if (!worker) {
      worker = new Worker(new URL("./bot.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (
        e: MessageEvent<{ id: number; action: BotAction }>,
      ) => {
        waiting.get(e.data.id)?.(e.data.action);
        waiting.delete(e.data.id);
      };
    }
    if (workerDict !== dict.version) {
      // cópia (o aparelho continua usando o dele para validar as jogadas do jogador)
      worker.postMessage({
        type: "dict",
        buffer: dict.dawg.data.slice().buffer,
        version: dict.version,
      });
      workerDict = dict.version;
    }
    return worker;
  } catch {
    return null;
  }
}

export function runBot(
  view: BotView,
  dict: DawgValidator,
  seed: string,
  salt: string,
): Promise<BotAction> {
  const w = getWorker(dict);
  if (!w)
    return new Promise((resolve) =>
      setTimeout(
        () => resolve(chooseBotAction(view, dict, seeded(seed, salt))),
        0,
      ),
    );
  return new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, resolve);
    w.postMessage({ type: "move", id, view, seed, salt });
  });
}
