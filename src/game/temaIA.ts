import type { Puzzle } from "./crossword-engine";
import type { Lang } from "../i18n";

/**
 * Crie seu tema (tabuleiro por tema com IA). O jogador digita um tema; a Function `temaIA` pede à IA
 * uma lista de palavras e nomes do universo do tema, com pista e dica, e devolve só as entradas que
 * passam nas regras do jogo. A grade é montada aqui, no aparelho, a partir dessa lista: o mesmo tema
 * rende grades novas sem chamar a IA de novo (Meus temas).
 */
export interface TemaEntrada {
  /** Resposta em maiúsculas, sem acento (o formato das grades). */
  palavra: string;
  /**
   * "nome": nome próprio do universo do tema (ZICO, RONY); "palavra": palavra de dicionário do tema;
   * "sigla": sigla famosa do tema (TI, CPU, VAR), curta, boa para fechar buracos sem sair do tema.
   */
  tipo: "palavra" | "nome" | "sigla";
  /** Rótulo curto da casa da grade (até 18 caracteres). */
  pista: string;
  /** Pista completa do painel (até 70 caracteres). */
  dica?: string;
}

/** Resposta da Function: o tema usado (o pedido ou o adaptado) e a lista que serve. */
export interface TemaResposta {
  tema: string;
  /** Frase para o jogador quando o tema pedido foi adaptado (vazio quando foi usado como pedido). */
  aviso: string;
  palavras: TemaEntrada[];
  /** Palavras do banco do jogo que o Jev deu como do tema (null/ausente: só as de 2 letras). */
  banco?: string[] | null;
  /** Criações que ainda cabem hoje para este jogador (o servidor conta). */
  restantes?: number;
}

export interface TemaIA {
  /** "ia-<slug>-<base36>": único no aparelho. */
  id: string;
  /** O tema que a IA usou (pode ser o adaptado). */
  nome: string;
  /** O que o jogador digitou. */
  pedido: string;
  aviso: string;
  lang: Lang;
  palavras: TemaEntrada[];
  /** Palavras do banco do jogo aprovadas pelo Jev para este tema (ver `bancoDoTema`). */
  banco?: string[];
  criadoEm: number;
  /** Grades já montadas (as mais recentes primeiro); a partida e a sala usam uma delas pelo id. */
  grades: Puzzle[];
}

/** Prefixo dos ids das grades dos temas da IA: contam como partidas do Casual ("casual-"). */
export const TEMA_IA_PREFIX = "casual-ia-";
/** Tamanhos oferecidos: as grades pequenas dão partidas curtas (e a IA acerta mais em palavras curtas). */
export const TEMA_IA_SIZES = [
  { id: "6x6", rows: 6, cols: 6, minWords: 6 },
  { id: "7x7", rows: 7, cols: 7, minWords: 7 },
] as const;
export type TemaIASize = (typeof TEMA_IA_SIZES)[number]["id"];
/** Preço de um tema novo, em moedas. Grade nova de um tema já criado não custa nada. */
export const TEMA_IA_PRICE = 150;
/** Temas novos por dia (o servidor também limita; o vídeo dá um de graça por dia). */
export const TEMA_IA_PER_DAY = 5;
/** Tamanho máximo do texto do tema. */
export const TEMA_MAX_CHARS = 40;
/** Grades guardadas por tema (as antigas saem; a lista de palavras fica). */
const GRADES_GUARDADAS = 4;

/** Texto do tema como vai ao servidor: uma linha, sem espaços sobrando, até TEMA_MAX_CHARS. */
export const limparTema = (texto: string) =>
  texto.replace(/\s+/g, " ").trim().slice(0, TEMA_MAX_CHARS);

/** Chave do tema para o cache: minúsculas, sem acento nem pontuação ("Harry Potter!" → "harry-potter"). */
export const slugTema = (texto: string) =>
  limparTema(texto)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "tema";

/** Número pseudoaleatório estável (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

type Dir = "h" | "v";
type Arrow = "right" | "down";
interface Slot {
  word: string;
  r: number;
  c: number;
  dir: Dir;
  cr: number;
  cc: number;
  arrow: Arrow;
}
interface State {
  letters: string[];
  clues: Map<number, Set<Arrow>>;
  slots: Slot[];
}

/** Peso dos nomes do universo do tema (ZICO, RONY): a grade dá preferência a eles. */
const NAME_WEIGHT = 4;

/** Ajustes do montador (os valores padrão são os medidos como melhores; os testes podem trocar). */
export interface Ajustes {
  beam: number;
  perState: number;
  sample: number;
  /** Pesos da nota da grade: casas com letra, palavras, nomes do tema e casas mortas (nem letra nem pista). */
  wLetters: number;
  wSlots: number;
  wNames: number;
  wDead: number;
  /** Palavras de 2 letras também podem ser postas (não só aparecer cruzando). */
  use2: boolean;
  /** Na escolha da grade final: quanto custa cada casa morta a mais numa linha ou coluna que já tem 3. */
  wBand: number;
  /** Palavras curtas do tema postas depois, só para fechar buracos (casas mortas), no máximo. */
  maxFill: number;
  /** Quanto vale uma palavra do banco (fora do tema) perto de uma do tema (1 = igual). */
  wBanco: number;
  /** Parte máxima da grade que pode ser do banco (0 a 1). */
  maxBanco: number;
}
export const AJUSTES: Ajustes = {
  beam: 8,
  perState: 5,
  sample: 110,
  wLetters: 1,
  wSlots: 10,
  wNames: NAME_WEIGHT * 2,
  wDead: 0,
  wBand: 25,
  use2: true,
  maxFill: 6,
  wBanco: 0.3,
  maxBanco: 0.4,
};

/**
 * Montador de grades de palavras cruzadas diretas (com setas): busca em feixe que põe uma palavra
 * por vez cruzando com as já postas. Toda sequência de 2+ letras que se forma precisa ser uma
 * palavra da lista (com a casa de pista antes dela), e as casas de pista nunca têm letra.
 */
function montador(
  rows: number,
  cols: number,
  entries: TemaEntrada[],
  rand: () => number,
  cfg: Ajustes = AJUSTES,
  bancoSet: Set<string> = new Set(),
) {
  const themeSet = new Set(entries.map((e) => e.palavra));
  const valid = (w: string) => themeSet.has(w) || bancoSet.has(w);
  const doBanco = (s: State) =>
    s.slots.filter((x) => bancoSet.has(x.word)).length;
  const nameSet = new Set(
    entries.filter((e) => e.tipo === "nome").map((e) => e.palavra),
  );
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
  const shuffled = <T>(list: T[]) => {
    const o = [...list];
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [o[i], o[j]] = [o[j], o[i]];
    }
    return o;
  };
  const at = (r: number, c: number) => r * cols + c;
  const inside = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < rows && c < cols;
  const fresh = (): State => ({
    letters: Array<string>(rows * cols).fill(""),
    clues: new Map(),
    slots: [],
  });
  const addArrow = (clues: Map<number, Set<Arrow>>, k: number, arrow: Arrow) =>
    clues.set(k, new Set([...(clues.get(k) ?? []), arrow]));

  function place(state: State, word: string, r: number, c: number, dir: Dir) {
    const dr = dir === "v" ? 1 : 0;
    const dc = dir === "h" ? 1 : 0;
    const cr = r - dr;
    const cc = c - dc;
    if (!inside(cr, cc) || state.letters[at(cr, cc)]) return null;
    const arrow: Arrow = dir === "h" ? "right" : "down";
    if (state.clues.get(at(cr, cc))?.has(arrow)) return null;
    const endR = r + dr * word.length;
    const endC = c + dc * word.length;
    if (endR > rows || endC > cols) return null;
    if (inside(endR, endC) && state.letters[at(endR, endC)]) return null;
    let crossings = 0;
    const letters = [...state.letters];
    for (let i = 0; i < word.length; i++) {
      const k = at(r + dr * i, c + dc * i);
      if (state.clues.has(k)) return null;
      if (letters[k] && letters[k] !== word[i]) return null;
      if (letters[k]) crossings++;
      letters[k] = word[i];
    }
    const clues = new Map(state.clues);
    const shared = clues.has(at(cr, cc));
    addArrow(clues, at(cr, cc), arrow);
    const next: State = {
      letters,
      clues,
      slots: [...state.slots, { word, r, c, dir, cr, cc, arrow }],
    };
    const keyOf = (d: Dir, r0: number, c0: number, len: number) =>
      `${d}:${r0},${c0},${len}`;
    const runKeys = new Set<string>();
    const words = new Set(next.slots.map((x) => x.word));
    const known = new Set(
      next.slots.map((x) => keyOf(x.dir, x.r, x.c, x.word.length)),
    );
    for (const d of ["h", "v"] as const) {
      const outer = d === "h" ? rows : cols;
      const inner = d === "h" ? cols : rows;
      for (let a = 0; a < outer; a++) {
        const cell = (x: number) => letters[d === "h" ? at(a, x) : at(x, a)];
        let b = 0;
        while (b < inner) {
          if (!cell(b)) {
            b++;
            continue;
          }
          const start = b;
          while (b < inner && cell(b)) b++;
          const len = b - start;
          if (len < 2) continue;
          const r0 = d === "h" ? a : start;
          const c0 = d === "h" ? start : a;
          const key = keyOf(d, r0, c0, len);
          runKeys.add(key);
          if (known.has(key)) continue;
          let text = "";
          for (let x = start; x < b; x++) text += cell(x);
          // Sequência que se formou sem querer: só vale se também for uma palavra do tema.
          if (!valid(text) || words.has(text)) return null;
          const ar: Arrow = d === "h" ? "right" : "down";
          const icr = d === "h" ? r0 : r0 - 1;
          const icc = d === "h" ? c0 - 1 : c0;
          if (!inside(icr, icc) || letters[at(icr, icc)]) return null;
          if (clues.get(at(icr, icc))?.has(ar)) return null;
          addArrow(clues, at(icr, icc), ar);
          next.slots.push({
            word: text,
            r: r0,
            c: c0,
            dir: d,
            cr: icr,
            cc: icc,
            arrow: ar,
          });
          words.add(text);
        }
      }
    }
    for (const x of next.slots)
      if (!runKeys.has(keyOf(x.dir, x.r, x.c, x.word.length))) return null;
    // O banco só completa: nunca passa de maxBanco da grade.
    if (
      bancoSet.size &&
      doBanco(next) > Math.max(1, next.slots.length * cfg.maxBanco)
    )
      return null;
    for (const k of clues.keys()) if (letters[k]) return null;
    return { state: next, crossings, shared };
  }

  function moves(
    state: State,
    words: string[],
    used: Set<string>,
    extra: string[] = [],
  ) {
    const options: { w: string; state: State; score: number }[] = [];
    // O banco entra só cruzando (nunca solto) e numa amostra menor que a do tema.
    const sample = [
      ...shuffled(words).slice(0, cfg.sample),
      ...shuffled(extra).slice(0, extra.length ? cfg.sample : 0),
    ];
    const add = (w: string, res: ReturnType<typeof place>) => {
      if (!res) return;
      const score =
        res.crossings * 2 +
        (res.shared ? 3 : 0) -
        w.length * 0.4 +
        (nameSet.has(w) ? NAME_WEIGHT : 0) -
        (bancoSet.has(w) ? 4 : 0) +
        rand() * 2;
      options.push({ w, state: res.state, score });
    };
    for (const w of sample) {
      if (used.has(w)) continue;
      for (let i = 0; i < w.length; i++)
        for (let k = 0; k < rows * cols; k++) {
          if (state.letters[k] !== w[i]) continue;
          const r = Math.floor(k / cols);
          const c = k % cols;
          add(w, place(state, w, r - i, c, "v"));
          add(w, place(state, w, r, c - i, "h"));
        }
    }
    for (const w of sample.slice(0, Math.min(40, cfg.sample))) {
      if (used.has(w)) continue;
      for (let n = 0; n < 14; n++)
        add(
          w,
          place(
            state,
            w,
            Math.floor(rand() * rows),
            Math.floor(rand() * cols),
            rand() < 0.5 ? "h" : "v",
          ),
        );
    }
    return options.sort((a, b) => b.score - a.score);
  }

  const value = (s: State) => {
    const letters = s.letters.filter(Boolean).length;
    const dead = rows * cols - letters - s.clues.size;
    const banco = doBanco(s);
    return (
      (s.slots.length - banco * (1 - cfg.wBanco)) * cfg.wSlots +
      letters * cfg.wLetters +
      s.slots.filter((x) => nameSet.has(x.word)).length * cfg.wNames -
      dead * cfg.wDead
    );
  };

  function build(words: string[], extra: string[] = []) {
    let beam: State[] = [];
    const all4 = words.filter((w) => w.length >= 4);
    const names4 = all4.filter((w) => nameSet.has(w));
    const starters = names4.length && rand() < 0.7 ? names4 : all4;
    if (!starters.length) return null;
    for (let n = 0; n < 24 && beam.length < cfg.beam; n++) {
      const res = place(
        fresh(),
        pick(starters),
        1 + Math.floor(rand() * (rows - 2)),
        1 + Math.floor(rand() * (cols - 2)),
        rand() < 0.5 ? "h" : "v",
      );
      if (res) beam.push(res.state);
    }
    let best: State | null = null;
    for (let step = 0; step < 30 && beam.length; step++) {
      const next: State[] = [];
      const seen = new Set<string>();
      for (const state of beam) {
        const used = new Set(state.slots.map((x) => x.word));
        for (const o of moves(state, words, used, extra).slice(
          0,
          cfg.perState,
        )) {
          const key = o.state.slots
            .map((x) => `${x.word}@${x.r},${x.c},${x.dir}`)
            .sort()
            .join("|");
          if (seen.has(key)) continue;
          seen.add(key);
          next.push(o.state);
        }
      }
      if (!next.length) break;
      next.sort((a, b) => value(b) - value(a));
      beam = next.slice(0, cfg.beam);
      if (!best || value(beam[0]) > value(best)) best = beam[0];
    }
    return best;
  }

  /**
   * Segunda fase: com a grade do tema pronta, tenta fechar os buracos (casas mortas) com palavras
   * curtas do próprio tema (siglas incluídas), até `cfg.maxFill` delas, ficando com a versão de
   * menos casas mortas.
   */
  function fechar(start: State, fillWords: string[]) {
    if (!fillWords.length || !cfg.maxFill) return start;
    const deadOf = (s: State) =>
      rows * cols - s.letters.filter(Boolean).length - s.clues.size;
    let beam = [start];
    let best = start;
    for (let step = 0; step < cfg.maxFill && beam.length; step++) {
      const next: State[] = [];
      for (const state of beam) {
        const used = new Set(state.slots.map((x) => x.word));
        const opts = moves(state, fillWords, used);
        // Só vale pôr palavra que diminui as casas mortas.
        for (const o of opts
          .filter((o) => deadOf(o.state) < deadOf(state))
          .sort((a, b) => deadOf(a.state) - deadOf(b.state))
          .slice(0, cfg.perState))
          next.push(o.state);
      }
      next.sort((a, b) => deadOf(a) - deadOf(b));
      beam = next.slice(0, cfg.beam);
      if (beam[0] && deadOf(beam[0]) < deadOf(best)) best = beam[0];
    }
    return best;
  }

  /** Casas mortas concentradas: em cada linha e coluna, as que passam de 3 (faixa cinza). */
  const bands = (s: State) => {
    const dead = (r: number, c: number) =>
      !s.letters[r * cols + c] && !s.clues.has(r * cols + c);
    let over = 0;
    for (let r = 0; r < rows; r++) {
      let n = 0;
      for (let c = 0; c < cols; c++) if (dead(r, c)) n++;
      over += Math.max(0, n - 3);
    }
    for (let c = 0; c < cols; c++) {
      let n = 0;
      for (let r = 0; r < rows; r++) if (dead(r, c)) n++;
      over += Math.max(0, n - 3);
    }
    return over;
  };

  return { build, value, fechar, bands };
}

/** Entradas que cabem numa grade rows×cols: a casa de pista ocupa uma casa da linha ou coluna. */
export const cabem = (entries: TemaEntrada[], rows: number, cols: number) =>
  entries.filter(
    (e) =>
      e.palavra.length >= 2 && e.palavra.length <= Math.max(rows, cols) - 1,
  );

/**
 * Monta uma grade do tema. Faz `tries` tentativas e fica com a mais cheia (mais palavras, mais
 * letras, mais nomes do tema); devolve `null` se nenhuma chegar a `minWords` palavras. `evitar`:
 * conjuntos de palavras das grades anteriores do tema, para a grade nova não repetir as mesmas.
 */
export function montarGrade(
  entries: TemaEntrada[],
  opts: {
    id: string;
    rows: number;
    cols: number;
    minWords: number;
    seed: number;
    tries?: number;
    evitar?: string[][];
    world?: string;
    ajustes?: Partial<Ajustes>;
    /**
     * Palavras curtas de fora do tema (o banco do jogo, com pista revisada) que completam os
     * cruzamentos: valem menos que as do tema (`wBanco`) e são no máximo `maxBanco` da grade.
     */
    banco?: TemaEntrada[];
  },
): Puzzle | null {
  const { rows, cols, minWords, tries = 60 } = opts;
  const list = cabem(entries, rows, cols);
  const rand = rng(opts.seed);
  const cfg = { ...AJUSTES, ...opts.ajustes };
  const temaWords = new Set(list.map((e) => e.palavra));
  const bancoList = cabem(opts.banco ?? [], rows, cols).filter(
    (e) => !temaWords.has(e.palavra),
  );
  const bancoSet = new Set(bancoList.map((e) => e.palavra));
  const { build, value, fechar, bands } = montador(
    rows,
    cols,
    list,
    rand,
    cfg,
    bancoSet,
  );
  const words = list
    .map((e) => e.palavra)
    .filter((w) => w.length >= (cfg.use2 ? 2 : 3));
  const before = (opts.evitar ?? []).map((g) => new Set(g));
  // Quanto a grade repete da mais parecida já jogada (0 a 1).
  const repeats = (ws: string[]) =>
    before.length
      ? Math.max(
          ...before.map((g) => ws.filter((w) => g.has(w)).length / ws.length),
        )
      : 0;
  let best: { s: State; score: number } | null = null;
  for (let t = 0; t < tries; t++) {
    const s = build(words, [...bancoSet]);
    if (!s || s.slots.length < minWords) continue;
    const score =
      (value(s) - bands(s) * cfg.wBand) *
      (1 - 0.6 * repeats(s.slots.map((x) => x.word)));
    if (!best || score > best.score) best = { s, score };
  }
  if (!best) return null;
  // Fecha os buracos que sobraram com palavras curtas do tema e, depois delas, do banco.
  best = {
    ...best,
    s: fechar(best.s, [
      ...words.filter((w) => w.length <= 4),
      ...bancoList.filter((e) => e.palavra.length <= 4).map((e) => e.palavra),
    ]),
  };
  const byWord = new Map([...bancoList, ...list].map((e) => [e.palavra, e]));
  return {
    id: opts.id,
    number: 1,
    world: opts.world ?? "tema-ia",
    difficulty: "casual",
    rows,
    cols,
    words: best.s.slots.map((x) => {
      const e = byWord.get(x.word)!;
      return {
        id: x.word.toLowerCase(),
        clue: e.pista,
        answer: x.word,
        direction: x.dir === "h" ? "horizontal" : "vertical",
        startRow: x.r,
        startCol: x.c,
        clueRow: x.cr,
        clueCol: x.cc,
        arrow: x.arrow,
        ...(e.dica && { dica: e.dica }),
      };
    }),
  } as Puzzle;
}

/** Id de um tema novo, único no aparelho. */
export const novoTemaId = (nome: string, now = Date.now()) =>
  `ia-${slugTema(nome).slice(0, 24)}-${now.toString(36)}`;

/** Id de uma grade do tema: "casual-ia-<tema>-<n>" (conta como partida do Casual). */
export const gradeId = (tema: Pick<TemaIA, "id">, n: number) =>
  `${TEMA_IA_PREFIX}${tema.id.slice(3)}-${n}`;

/** O tema de uma grade, pelo id da grade. */
export const temaDaGrade = (temas: TemaIA[], puzzleId: string | undefined) =>
  puzzleId?.startsWith(TEMA_IA_PREFIX)
    ? temas.find((t) => t.grades.some((g) => g.id === puzzleId))
    : undefined;

/**
 * O banco que entra nas grades do tema: as palavras de 2 letras (a cola dos cruzamentos) e as que o
 * Jev deu como do tema no servidor. Tema sem essa lista (antigo, ou o Jev falhou) usa só as de 2.
 */
export const bancoDoTema = (
  banco: TemaEntrada[] | undefined,
  aprovadas: string[] | undefined,
): TemaEntrada[] => {
  const ok = new Set(aprovadas ?? []);
  return (banco ?? []).filter(
    (e) => e.palavra.length === 2 || ok.has(e.palavra),
  );
};

/** Banco do idioma (src/game/bancoTema, gerado por scripts/gerar-banco-tema.mjs): [palavra, pista]. */
export const bancoDe = (pares: [string, string][]): TemaEntrada[] =>
  pares.map(([palavra, pista]) => ({ palavra, tipo: "palavra", pista }));

/**
 * Monta e guarda uma grade nova do tema (no começo da lista; as mais antigas saem). `null` quando a
 * lista não rende grade nesse tamanho.
 */
export function novaGrade(
  tema: TemaIA,
  size: TemaIASize,
  seed: number,
  tries?: number,
  banco?: TemaEntrada[],
): { tema: TemaIA; grade: Puzzle } | null {
  const spec = TEMA_IA_SIZES.find((s) => s.id === size)!;
  const n =
    Math.max(0, ...tema.grades.map((g) => Number(g.id.split("-").pop()) || 0)) +
    1;
  const evitar = tema.grades.map((g) => g.words.map((w) => w.answer));
  // Algumas sementes não chegam ao mínimo: tenta outras e, na última, aceita uma palavra a menos
  // (melhor uma grade um pouco menor do que o jogador ficar sem partida).
  let grade: Puzzle | null = null;
  for (let round = 0; round < 4 && !grade; round++)
    grade = montarGrade(tema.palavras, {
      id: gradeId(tema, n),
      rows: spec.rows,
      cols: spec.cols,
      minWords: round < 3 ? spec.minWords : spec.minWords - 1,
      seed: seed + round * 7919,
      tries,
      evitar,
      banco,
    });
  if (!grade) return null;
  return {
    grade,
    tema: {
      ...tema,
      grades: [grade, ...tema.grades].slice(0, GRADES_GUARDADAS),
    },
  };
}
