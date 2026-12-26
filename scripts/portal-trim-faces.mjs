#!/usr/bin/env node
/**
 * Tira do pacote os rostos dos humores que ele não usa (ver VITE_FACE_MOODS em opponents.ts).
 * Uso: node scripts/portal-trim-faces.mjs dist-playkovo neutral,happy
 */
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const [dir, list] = process.argv.slice(2);
if (!dir || !list) {
  console.error("uso: portal-trim-faces.mjs <dist> <humor,humor>");
  process.exit(1);
}
const keep = new Set(list.split(","));
const faces = join(dir, "art", "opponents");
let removed = 0;
for (const f of readdirSync(faces)) {
  const mood = f.match(/-([a-z]+)\.webp$/)?.[1];
  if (mood && !keep.has(mood)) {
    rmSync(join(faces, f));
    removed++;
  }
}
console.log(
  `rostos: ${removed} arquivos tirados, humores mantidos: ${[...keep].join(", ")}`,
);
