/** Tipos de functions/builderOnline.js (regras do servidor do Construtor online, puras). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = Record<string, any>;
export interface Seat {
  uid: string;
  name: string;
  avatar: string;
  frame?: string;
}
export interface Action {
  type: "play" | "pass" | "exchange" | "resign";
  moveId: string;
  expectedRev: number;
  seq: number;
  placements?: { tileId: string; row: number; col: number }[];
  tileIds?: string[];
}
export interface Result {
  node: Node;
  reply?: Record<string, unknown>;
  error?: string;
  repeated?: boolean;
}
export const APPLIED_KEEP: number;
export const NO_MOVES_BUDGET_MS: number;
export const LOBBY_FRESH_MS: number;
export const BUILDER_TURN_MS: number;
export function isPreset(p: string): boolean;
export const BUILDER_LANGS: string[];
export function onlineConfig(lang: string, preset: string): unknown;
export function createNode(o: {
  code: string;
  host: Seat;
  lang: string;
  preset: string;
  invite?: { uid: string; name: string };
  dictVersion: string;
  seed: string;
  at?: number;
}): Result;
export function joinNode(node: Node, guest: Seat, at?: number): Result;
export function actNode(
  node: Node,
  uid: string,
  action: Action,
  dict: { version: string; has(w: string): boolean } | null,
  at?: number,
): Result;
export function rewardsFor(state: unknown, meta: Node): Node;
export function timeoutNode(node: Node, at?: number): Node | null;
export function resignNode(node: Node, uid: string, at?: number): Result;
export function cancelNode(node: Node, uid: string, at?: number): Result;
export function claimNode(node: Node, uid: string, claimId: string): Result;
export function mirrorOf(pub: { json: string }): Node;
