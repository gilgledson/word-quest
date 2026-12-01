// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/tiles.ts. Não edite.
/** Saco de letras: um conjunto finito de peças com id único, sorteado pela semente da partida. */
import { composition, letterPoints, VOWELS } from "./config.js";
import { seeded, shuffled } from "./rng.js";
                                                    

/** Todas as peças da partida, já embaralhadas (inclui a que vai para o centro). */
export function createTiles(
  lang             ,
  total        ,
  seed        ,
)         {
  const comp = composition(lang, total);
  const tiles         = [];
  for (const letter of Object.keys(comp).sort())
    for (let i = 0; i < comp[letter]; i++)
      tiles.push({
        id: `t${tiles.length}`,
        letter,
        points: letterPoints(lang, letter),
      });
  return shuffled(tiles, seeded(seed, "bag"));
}

export const isVowel = (lang             , letter        ) =>
  VOWELS[lang].includes(letter);

/** Tira até `n` peças do topo do saco. Nunca cria peças: com o saco vazio, não vem nada. */
export function draw(bag        , n        )                                 {
  const k = Math.max(0, Math.min(n, bag.length));
  return { drawn: bag.slice(0, k), bag: bag.slice(k) };
}

/** Mão "jogável": tem vogal e consoante (mãos de 1–2 peças no fim não contam). */
export function playableRack(lang             , rack        )          {
  if (rack.length < 3) return true;
  const v = rack.filter((t) => isVowel(lang, t.letter)).length;
  return v > 0 && v < rack.length;
}

export const sumPoints = (tiles        ) =>
  tiles.reduce((a, t) => a + t.points, 0);
