import type { Plugin } from "postcss";
declare function webStage(): Plugin;
declare namespace webStage {
  const postcss: true;
}
export default webStage;
export function containerCondition(params: string): string | null;
export function guardSelector(sel: string): string;
export function convertUnits(value: string): string;
