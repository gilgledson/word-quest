/// <reference lib="webworker" />
/** Bot do Construtor fora da tela principal: a busca de jogadas não trava a interface. */
import { chooseBotAction, type BotView } from "../../game/builder/bot";
import { DawgValidator } from "../../game/builder/dictionary";
import { seeded } from "../../game/builder/rng";
import { botValidator } from "../../game/builder/botVocab";
import { nobodyCanPlay } from "../../game/builder/endgame";
import { rackAvailability, suggestMove } from "../../game/builder/hint";
import type {
  Board,
  BuilderConfig,
  BuilderState,
  Tile,
} from "../../game/builder/types";

type RackAsk = {
  id: number;
  board: Board;
  rack: Tile[];
  config: BuilderConfig;
};

let dict: DawgValidator | null = null;
/** Só palavras comuns (botVocab.ts): o bot joga com este; a checagem de fim usa o completo. */
let bot: DawgValidator | null = null;

self.onmessage = (e: MessageEvent) => {
  const msg = e.data as
    | { type: "dict"; buffer: ArrayBuffer; version: string; words: string[] }
    | { type: "move"; id: number; view: BotView; seed: string; salt: string }
    | { type: "avail"; id: number; state: BuilderState }
    | ({ type: "hint" } & RackAsk)
    | ({ type: "mine" } & RackAsk);
  if (msg.type === "dict") {
    dict = new DawgValidator(new Uint32Array(msg.buffer), msg.version);
    bot = botValidator(msg.words, msg.version);
    return;
  }
  if (!dict) {
    self.postMessage({ id: msg.id, action: { kind: "pass" }, blocked: false });
    return;
  }
  if (msg.type === "hint") {
    self.postMessage({
      id: msg.id,
      hint: suggestMove(msg.board, msg.rack, bot ?? dict, dict, msg.config),
    });
    return;
  }
  if (msg.type === "mine") {
    self.postMessage({
      id: msg.id,
      availability: rackAvailability(msg.board, msg.rack, dict, msg.config),
    });
    return;
  }
  if (msg.type === "avail") {
    // busca com orçamento maior que a do bot: aqui não trava a tela
    self.postMessage({
      id: msg.id,
      blocked: nobodyCanPlay(msg.state, dict, 1500),
    });
    return;
  }
  const action = chooseBotAction(
    msg.view,
    bot ?? dict,
    seeded(msg.seed, msg.salt),
  );
  self.postMessage({ id: msg.id, action });
};
