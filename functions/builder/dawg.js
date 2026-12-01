// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/dawg.ts. Não edite.
/**
 * Dicionário compacto (DAWG: árvore de prefixos com os sufixos iguais fundidos), num Uint32Array.
 * Serve para as duas coisas: conferir uma palavra (`has`) e o bot andar letra a letra (`child`).
 * O arquivo publicado por idioma é exatamente este array (ver scripts/build-builder-dict.mjs).
 *
 * Cada aresta é um uint32: bits 0–4 letra, bit 5 "palavra termina aqui", bit 6 "última aresta do nó",
 * bits 7–31 índice do nó filho (0 = sem filhos). data[0] = índice do nó raiz.
 */
export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZÑ";
const LETTER_MASK = 0x1f;
const TERMINAL = 1 << 5;
const LAST = 1 << 6;
const SHIFT = 7;
const MAX_NODE = 2 ** 25 - 1;

export const letterIndex = (l        ) => ALPHABET.indexOf(l);

                     
                                
                 
               
              
 

/** Monta o DAWG a partir de palavras em ORDEM (algoritmo incremental de Daciuk et al.). */
export function buildDawg(sortedWords                  )              {
  const root            = { edges: new Map(), final: false };
  const register = new Map                   ();
  let nextId = 1;
  const signature = (n           ) => {
    let s = n.final ? "1" : "0";
    for (const [l, c] of n.edges) s += l + c.id;
    return s;
  };
  const minimize = (n           ) => {
    const entries = [...n.edges.entries()];
    if (!entries.length) return;
    const [l, child] = entries[entries.length - 1];
    if (child.id === undefined) {
      minimize(child);
      const sig = signature(child);
      const same = register.get(sig);
      if (same) n.edges.set(l, same);
      else {
        child.id = nextId++;
        child.sig = sig;
        register.set(sig, child);
      }
    }
  };
  let prev = "";
  for (const word of sortedWords) {
    if (word <= prev && prev) {
      if (word === prev) continue;
      throw new Error(`buildDawg: palavras fora de ordem (${prev} > ${word})`);
    }
    let i = 0;
    let node = root;
    while (
      i < word.length &&
      node.edges.has(word[i]) &&
      node.edges.get(word[i]) .id === undefined
    ) {
      node = node.edges.get(word[i]) ;
      i++;
    }
    minimize(node);
    // o prefixo comum pode passar por um nó já registrado: aí reaproveitamos só até ele
    while (i < word.length) {
      const n            = { edges: new Map(), final: false };
      node.edges.set(word[i], n);
      node = n;
      i++;
    }
    node.final = true;
    prev = word;
  }
  minimize(root);
  // serializa: cada nó com arestas vira um bloco contínuo
  const order              = [];
  const index = new Map                   ();
  const visit = (n           ) => {
    if (index.has(n) || !n.edges.size) return;
    index.set(n, -1);
    order.push(n);
    for (const c of n.edges.values()) visit(c);
  };
  visit(root);
  let pos = 1;
  for (const n of order) {
    index.set(n, pos);
    pos += n.edges.size;
  }
  if (pos > MAX_NODE) throw new Error("buildDawg: dicionário grande demais");
  const data = new Uint32Array(pos);
  data[0] = root.edges.size ? index.get(root)  : 0;
  for (const n of order) {
    let at = index.get(n) ;
    const edges = [...n.edges.entries()].sort(
      (a, b) => letterIndex(a[0]) - letterIndex(b[0]),
    );
    edges.forEach(([l, c], i) => {
      const li = letterIndex(l);
      if (li < 0) throw new Error(`buildDawg: letra fora do alfabeto: ${l}`);
      const target = c.edges.size ? index.get(c)  : 0;
      data[at++] =
        li |
        (c.final ? TERMINAL : 0) |
        (i === edges.length - 1 ? LAST : 0) |
        (target * 2 ** SHIFT);
    });
  }
  return data;
}

/** Leitura do DAWG. `node` é um índice de bloco (0 = sem filhos). */
export class Dawg {
           data             ;
           root        ;
  constructor(data             ) {
    this.data = data;
    this.root = data[0];
  }
  /** Aresta da letra `li` saindo do nó, ou -1. */
  edge(node        , li        )         {
    if (!node) return -1;
    const d = this.data;
    for (let i = node; i < d.length; i++) {
      const e = d[i];
      if ((e & LETTER_MASK) === li) return e;
      if (e & LAST) return -1;
    }
    return -1;
  }
  static target = (edge        ) => Math.floor(edge / 2 ** SHIFT);
  static terminal = (edge        ) => (edge & TERMINAL) !== 0;
  static letter = (edge        ) => ALPHABET[edge & LETTER_MASK];
  /** Todas as arestas de um nó. */
  *edges(node        )                    {
    if (!node) return;
    const d = this.data;
    for (let i = node; i < d.length; i++) {
      yield d[i];
      if (d[i] & LAST) return;
    }
  }
  /** Nó alcançado lendo `prefix` (0 se não houver continuação) e se `prefix` é palavra. */
  walk(prefix        )                                                   {
    let node = this.root;
    let word = false;
    for (let i = 0; i < prefix.length; i++) {
      const e = this.edge(node, letterIndex(prefix[i]));
      if (e < 0) return { node: 0, word: false, exists: false };
      node = Dawg.target(e);
      word = Dawg.terminal(e);
    }
    return { node, word, exists: true };
  }
  has(word        )          {
    return word.length > 0 && this.walk(word).word;
  }
}
