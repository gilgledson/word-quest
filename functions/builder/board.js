// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/board.ts. Não edite.
/** Tabuleiro: coordenadas, casas especiais (simétricas) e consultas simples. */
                                                                 

export const cellKey = (row        , col        ) => `${row},${col}`;
export const parseKey = (k        )                   => {
  const [r, c] = k.split(",");
  return [Number(r), Number(c)];
};
export const center = (size        ) => (size - 1) / 2;
export const inside = (size        , r        , c        ) =>
  r >= 0 && c >= 0 && r < size && c < size;

/**
 * Casas especiais por tamanho, num oitavo do tabuleiro: (dr, dc) a partir do centro, com dr ≤ dc.
 * Cada ponto vira até 8 casas simétricas.
 */
const LAYOUTS                                                               = {
  7: {
    "2P": [[2, 2]],
    "3L": [[3, 3]],
    "2L": [
      [0, 2],
      [1, 3],
    ],
  },
  9: {
    "3P": [[4, 4]],
    "2P": [
      [2, 2],
      [3, 3],
    ],
    "3L": [[1, 3]],
    "2L": [
      [0, 4],
      [1, 1],
      [2, 4],
    ],
  },
  11: {
    "3P": [
      [5, 5],
      [0, 5],
    ],
    "2P": [
      [2, 2],
      [3, 3],
      [4, 4],
    ],
    "3L": [
      [1, 3],
      [3, 5],
    ],
    "2L": [
      [0, 3],
      [1, 1],
      [2, 5],
    ],
  },
  13: {
    "3P": [
      [6, 6],
      [0, 6],
    ],
    "2P": [
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
    ],
    "3L": [
      [1, 4],
      [4, 6],
    ],
    "2L": [
      [0, 3],
      [1, 1],
      [2, 6],
      [3, 5],
    ],
  },
};

export function premiumLayout(
  size        ,
  density                ,
)                          {
  if (density === "none") return {};
  const layout = LAYOUTS[size] ?? LAYOUTS[11];
  const mid = center(size);
  const out                          = {};
  for (const [kind, points] of Object.entries(layout)     
            
                       
     ) {
    if (density === "light" && (kind === "3P" || kind === "3L")) continue;
    for (const [dr, dc] of points)
      for (const [a, b] of [
        [dr, dc],
        [dc, dr],
      ])
        for (const sr of [-1, 1])
          for (const sc of [-1, 1]) {
            const r = mid + sr * a;
            const c = mid + sc * b;
            if (inside(size, r, c) && !(r === mid && c === mid))
              out[cellKey(r, c)] = kind;
          }
  }
  return out;
}

export function emptyBoard(size        , density                )        {
  return { size, tiles: {}, premiums: premiumLayout(size, density) };
}

export const tileCount = (b       ) => Object.keys(b.tiles).length;
export const isFull = (b       ) => tileCount(b) >= b.size * b.size;

/**
 * Casas vazias vizinhas (em cima, embaixo, dos lados) de alguma letra: possíveis pontos de conexão.
 * Só uma ajuda visual; não garante que dê palavra.
 */
export function connectCells(b       )           {
  const out = new Set        ();
  for (const k of Object.keys(b.tiles)) {
    const [r, c] = parseKey(k);
    for (const [dr, dc] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nr = r + dr;
      const nc = c + dc;
      const nk = cellKey(nr, nc);
      if (inside(b.size, nr, nc) && !b.tiles[nk]) out.add(nk);
    }
  }
  return [...out];
}
