// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/bot.ts. Não edite.
/**
 * Bot do Construtor: escolhe a jogada pela dificuldade. Recebe só a visão dele (tabuleiro, a própria
 * mão, quantas peças há no saco e os placares) e nunca a mão do adversário. O "especialista" estima o
 * risco de abrir casas especiais usando só peças ainda não vistas (probabilidade), não as do rival.
 */
import { connectCells, cellKey } from "./board.js";
import { composition, VOWELS } from "./config.js";
                                                     
import { generateMoves,                } from "./movegen.js";
             
        
           
                
            
       
                    

                          
               
               
                   
                        
 

                       
                                                            
                                           
                     

                             
                                    
                   
                        
                   
 
/** Limites de processamento por dificuldade (aparelhos fracos primeiro). */
export const BOT_PROFILES                               = {
  iniciante: { budgetMs: 150, maxCandidates: 150, maxTiles: 3 },
  facil: { budgetMs: 250, maxCandidates: 400, maxTiles: 4 },
  intermediario: { budgetMs: 450, maxCandidates: 1500, maxTiles: 7 },
  dificil: { budgetMs: 700, maxCandidates: 3000, maxTiles: 7 },
  especialista: { budgetMs: 1000, maxCandidates: 5000, maxTiles: 7 },
};

/** Valor da mão que sobra: equilíbrio de vogais, repetidas e letras difíceis. */
export function leaveValue(config               , leave        )         {
  if (!leave.length) return 0;
  const vowels = VOWELS[config.lang];
  const v = leave.filter((t) => vowels.includes(t.letter)).length;
  const ratio = v / leave.length;
  let value = -Math.abs(ratio - 0.43) * 10;
  const counts = new Map                ();
  for (const t of leave) counts.set(t.letter, (counts.get(t.letter) ?? 0) + 1);
  for (const n of counts.values()) if (n > 1) value -= (n - 1) * 2.5;
  for (const t of leave) if (t.points >= 8) value -= 3;
  if (
    leave.some((t) => t.letter === "Q") &&
    !leave.some((t) => t.letter === "U")
  )
    value -= 6;
  if (leave.some((t) => t.letter === "S")) value += 2;
  return value;
}

const PREMIUM_RISK                         = {
  "3P": 14,
  "2P": 7,
  "3L": 5,
  "2L": 2,
};

/** Peças ainda não vistas por quem joga (saco + mão do rival), só pela composição pública. */
export function unseenAverage(view         )         {
  const comp = composition(view.config.lang, view.config.totalTiles);
  const left                         = { ...comp };
  for (const t of [...Object.values(view.board.tiles), ...view.rack])
    left[t.letter] = (left[t.letter] ?? 0) - 1;
  let n = 0;
  let pts = 0;
  const ptsOf = new Map(
    [...Object.values(view.board.tiles), ...view.rack].map((t) => [
      t.letter,
      t.points,
    ]),
  );
  for (const [l, k] of Object.entries(left))
    if (k > 0) {
      n += k;
      pts += k * (ptsOf.get(l) ?? 2);
    }
  return n ? pts / n : 0;
}

/** Risco de deixar casas especiais ao alcance do rival (estimativa, sem ver a mão dele). */
function openingRisk(board       , c           , avg        )         {
  const before = new Set(connectCells(board));
  const after = { ...board, tiles: { ...board.tiles } };
  for (const p of c.placements)
    after.tiles[cellKey(p.row, p.col)] = {
      id: p.tileId,
      letter: "?",
      points: 0,
    };
  let risk = 0;
  for (const k of connectCells(after))
    if (!before.has(k) && board.premiums[k])
      risk += PREMIUM_RISK[board.premiums[k]] * (avg / 2);
  return risk;
}

const rackLeave = (rack        , c           ) => {
  const used = new Set(c.placements.map((p) => p.tileId));
  return rack.filter((t) => !used.has(t.id));
};

/** Escolhe a ação do bot. `rand` vem da semente da partida (reproduzível). */
export function chooseBotAction(
  view         ,
  validator               ,
  rand              ,
)            {
  const level = view.config.difficulty;
  const prof = BOT_PROFILES[level];
  const cands = generateMoves(view.board, view.rack, validator, view.config, {
    budgetMs: prof.budgetMs,
    maxCandidates: prof.maxCandidates,
    maxTiles: Math.min(prof.maxTiles, view.rack.length),
  });
  if (!cands.length) return fallback(view);
  const pick = (c           )            => ({
    kind: "play",
    placements: c.placements,
    score: c.analysis.score,
  });
  const byScore = [...cands].sort(
    (a, b) => b.analysis.score - a.analysis.score,
  );
  switch (level) {
    case "iniciante": {
      const short = byScore.filter((c) =>
        c.analysis.words.every((w) => w.text.length <= 4),
      );
      const list = short.length ? short : byScore;
      const low = list.slice(Math.floor(list.length * 0.7));
      const from = low.length ? low : list;
      return pick(from[Math.floor(rand() * from.length)]);
    }
    case "facil": {
      const target = byScore[0].analysis.score * 0.6;
      const near = [...byScore].sort(
        (a, b) =>
          Math.abs(a.analysis.score - target) -
          Math.abs(b.analysis.score - target),
      );
      const top = near.slice(0, 4);
      return pick(top[Math.floor(rand() * top.length)]);
    }
    case "intermediario":
      return pick(byScore[0]);
    case "dificil":
    case "especialista": {
      const avg = level === "especialista" ? unseenAverage(view) : 0;
      const value = (c           ) =>
        c.analysis.score +
        (view.bagCount > 0
          ? leaveValue(view.config, rackLeave(view.rack, c))
          : 0) -
        (level === "especialista" ? openingRisk(view.board, c, avg) : 0);
      let best = byScore[0];
      let bestV = value(best);
      for (const c of byScore.slice(1, 300)) {
        const v = value(c);
        if (v > bestV) {
          best = c;
          bestV = v;
        }
      }
      return pick(best);
    }
  }
}

/** Sem jogada: troca as piores peças se o saco deixar, senão passa. */
function fallback(view         )            {
  const n = Math.min(
    view.rack.length,
    Math.max(1, Math.ceil(view.rack.length / 2)),
  );
  if (view.bagCount >= n && view.rack.length) {
    const worst = [...view.rack]
      .sort((a, b) => b.points - a.points)
      .slice(0, n);
    return { kind: "exchange", tileIds: worst.map((t) => t.id) };
  }
  return { kind: "pass" };
}
