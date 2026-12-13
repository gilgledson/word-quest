// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/rng.ts. Não edite.
/** Sorteio com semente (o mesmo do motor clássico), para a partida ser reproduzível no servidor e nos testes. */
export const hash = (text        ) => {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};
export const random = (seed        ) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const seeded = (seed        , salt                 ) =>
  random(hash(`${seed}:${salt}`));
/** Embaralha uma cópia (Fisher–Yates). */
export function shuffled   (items              , rand              )      {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
