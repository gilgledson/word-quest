/// <reference lib="webworker" />
/** Bot do Construtor fora da tela principal: a busca de jogadas não trava a interface. */
import { chooseBotAction, type BotView } from "../../game/builder/bot";
import { DawgValidator } from "../../game/builder/dictionary";
import { seeded } from "../../game/builder/rng";

let dict: DawgValidator | null = null;

self.onmessage = (e: MessageEvent) => {
  const msg = e.data as
    | { type: "dict"; buffer: ArrayBuffer; version: string }
    | { type: "move"; id: number; view: BotView; seed: string; salt: string };
  if (msg.type === "dict") {
    dict = new DawgValidator(new Uint32Array(msg.buffer), msg.version);
    return;
  }
  if (!dict) {
    self.postMessage({ id: msg.id, action: { kind: "pass" } });
    return;
  }
  const action = chooseBotAction(msg.view, dict, seeded(msg.seed, msg.salt));
  self.postMessage({ id: msg.id, action });
};
