/// <reference lib="webworker" />
/** Bot do Construtor fora da tela principal: a busca de jogadas não trava a interface. */
import { chooseBotAction, type BotView } from "../../game/builder/bot";
import { DawgValidator } from "../../game/builder/dictionary";
import { seeded } from "../../game/builder/rng";
import { nobodyCanPlay } from "../../game/builder/endgame";
import type { BuilderState } from "../../game/builder/types";

let dict: DawgValidator | null = null;

self.onmessage = (e: MessageEvent) => {
  const msg = e.data as
    | { type: "dict"; buffer: ArrayBuffer; version: string }
    | { type: "move"; id: number; view: BotView; seed: string; salt: string }
    | { type: "avail"; id: number; state: BuilderState };
  if (msg.type === "dict") {
    dict = new DawgValidator(new Uint32Array(msg.buffer), msg.version);
    return;
  }
  if (!dict) {
    self.postMessage({ id: msg.id, action: { kind: "pass" }, blocked: false });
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
  const action = chooseBotAction(msg.view, dict, seeded(msg.seed, msg.salt));
  self.postMessage({ id: msg.id, action });
};
