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
import { botValidator } from "../../game/builder/botVocab";
import { botWords } from "./botVocabLoader";
import { nobodyCanPlay } from "../../game/builder/endgame";
import type { BuilderState } from "../../game/builder/types";

let worker: Worker | null = null;
let workerDict = "";
let nextId = 1;
const waiting = new Map<
  number,
  (a: { action?: BotAction; blocked?: boolean }) => void
>();

function getWorker(dict: DawgValidator, words: string[] = []): Worker | null {
  if (typeof Worker === "undefined" || import.meta.env.MODE === "test")
    return null;
  try {
    if (!worker) {
      worker = new Worker(new URL("./bot.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (
        e: MessageEvent<{ id: number; action?: BotAction; blocked?: boolean }>,
      ) => {
        waiting.get(e.data.id)?.(e.data);
        waiting.delete(e.data.id);
      };
    }
    if (workerDict !== dict.version) {
      // cópia (o aparelho continua usando o dele para validar as jogadas do jogador)
      worker.postMessage({
        type: "dict",
        buffer: dict.dawg.data.slice().buffer,
        version: dict.version,
        words,
      });
      workerDict = dict.version;
    }
    return worker;
  } catch {
    return null;
  }
}

/** Vocabulário do bot já montado (sem Worker: testes). */
const inline = new Map<string, DawgValidator>();

/**
 * Jogada do bot com o vocabulário COMUM da língua da partida (botVocab.ts): o bot nunca joga
 * abreviações, raridades ou palavras de outra língua, mesmo que o dicionário completo as aceite.
 */
export async function runBot(
  view: BotView,
  dict: DawgValidator,
  seed: string,
  salt: string,
): Promise<BotAction> {
  const words = await botWords(view.config.lang, dict);
  const w = getWorker(dict, words);
  if (!w) {
    let bot = inline.get(dict.version);
    if (!bot)
      inline.set(dict.version, (bot = botValidator(words, dict.version)));
    return chooseBotAction(view, bot, seeded(seed, salt));
  }
  return new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, (r) => resolve(r.action ?? { kind: "pass" }));
    w.postMessage({ type: "move", id, view, seed, salt });
  });
}

/**
 * Ninguém consegue jogar (saco vazio e todas as mãos sem jogada, COMPROVADO)? Partida local: roda no
 * Worker para não travar a tela. Busca incompleta responde false.
 */
export async function runNobodyCanPlay(
  state: BuilderState,
  dict: DawgValidator,
): Promise<boolean> {
  // o Worker recebe junto o vocabulário do bot (o fim, porém, usa o dicionário COMPLETO)
  const w = getWorker(dict, await botWords(state.config.lang, dict));
  if (!w) return nobodyCanPlay(state, dict, 1500);
  return new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, (r) => resolve(!!r.blocked));
    w.postMessage({ type: "avail", id, state });
  });
}
