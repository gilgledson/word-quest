/** Tipos das regras da conta ligada ao Play Games (functions/account.js). */
export interface AccountProgress {
  tier?: string;
  weekXp?: number;
  duelWins?: number;
  words?: number;
  friends?: number;
}
export function accountScore(p: AccountProgress): number[];
export function keepAccount(
  linked: AccountProgress,
  caller: AccountProgress,
): "linked" | "caller";
export function playLinkAction(p: {
  linked?: string | null;
  caller: string;
  callerHasGoogle: boolean;
  keep?: () => "linked" | "caller";
}): "link" | "conflict" | "keep-caller" | "switch";
