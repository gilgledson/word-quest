/** Tipos da exclusão de conta (functions/accountDelete.js). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = Record<string, any>;
export function goneName(lang?: string): string;
export function ownPaths(uid: string): string[];
export function roomWithout(
  room: Node | null,
  uid: string,
  at: number,
): Node | null | undefined;
export function gameWithout(
  node: Node | null,
  uid: string,
  at: number,
): Node | null | undefined;
export function deletePlayer(
  db: unknown,
  uid: string,
  removeUser: () => Promise<void>,
  now?: number,
): Promise<{ matches: number }>;
