import type { Plugin } from "postcss";
declare function webStage(): Plugin;
declare namespace webStage {
  const postcss: true;
}
export default webStage;
export function containerCondition(params: string): string | null;
export function guardSelector(sel: string): string;
export function convertUnits(value: string): string;
export function transformFallback(
  decls: { prop: string; value: string }[],
): string | null;
export function flatSelector(sel: string): string;
