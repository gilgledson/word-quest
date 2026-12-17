// Gerado de src/game/temaIA.ts (npm run build:grade-servidor). Não edite.
// src/game/temaIA.ts
/** Prefixo dos ids das grades dos temas da IA: contam como partidas do Casual ("casual-"). */
const TEMA_IA_PREFIX = "casual-ia-";
/** Tamanhos oferecidos: as grades pequenas dão partidas curtas (e a IA acerta mais em palavras curtas). */
const TEMA_IA_SIZES = [{
	id: "6x6",
	rows: 6,
	cols: 6,
	minWords: 6
}, {
	id: "7x7",
	rows: 7,
	cols: 7,
	minWords: 7
}];
/** Preço de um tema novo, em moedas. Grade nova de um tema já criado não custa nada. */
const TEMA_IA_PRICE = 150;
/** Temas novos por dia (o servidor também limita; o vídeo dá um de graça por dia). */
const TEMA_IA_PER_DAY = 5;
/** Tamanho máximo do texto do tema. */
const TEMA_MAX_CHARS = 40;
/** Grades guardadas por tema (as antigas saem; a lista de palavras fica). */
const GRADES_GUARDADAS = 4;
/** Texto do tema como vai ao servidor: uma linha, sem espaços sobrando, até TEMA_MAX_CHARS. */
const limparTema = (texto) => texto.replace(/\s+/g, " ").trim().slice(0, 40);
/** Chave do tema para o cache: minúsculas, sem acento nem pontuação ("Harry Potter!" → "harry-potter"). */
const slugTema = (texto) => limparTema(texto).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9ñ]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "tema";
/** Número pseudoaleatório estável (mulberry32). */
function rng(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 1831565813 >>> 0;
		let t = a;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
	};
}
/** Peso dos nomes do universo do tema (ZICO, RONY): a grade dá preferência a eles. */
const NAME_WEIGHT = 4;
const AJUSTES = {
	beam: 8,
	perState: 5,
	sample: 110,
	wLetters: 1,
	wSlots: 10,
	wNames: 8,
	wDead: 0,
	wBand: 25,
	use2: true,
	maxFill: 6,
	wBanco: .3,
	maxBanco: .4
};
/**
* Montador de grades de palavras cruzadas diretas (com setas): busca em feixe que põe uma palavra
* por vez cruzando com as já postas. Toda sequência de 2+ letras que se forma precisa ser uma
* palavra da lista (com a casa de pista antes dela), e as casas de pista nunca têm letra.
*/
function montador(rows, cols, entries, rand, cfg = AJUSTES, bancoSet = /* @__PURE__ */ new Set()) {
	const themeSet = new Set(entries.map((e) => e.palavra));
	const valid = (w) => themeSet.has(w) || bancoSet.has(w);
	const doBanco = (s) => s.slots.filter((x) => bancoSet.has(x.word)).length;
	const nameSet = new Set(entries.filter((e) => e.tipo === "nome").map((e) => e.palavra));
	const pick = (list) => list[Math.floor(rand() * list.length)];
	const shuffled = (list) => {
		const o = [...list];
		for (let i = o.length - 1; i > 0; i--) {
			const j = Math.floor(rand() * (i + 1));
			[o[i], o[j]] = [o[j], o[i]];
		}
		return o;
	};
	const at = (r, c) => r * cols + c;
	const inside = (r, c) => r >= 0 && c >= 0 && r < rows && c < cols;
	const fresh = () => ({
		letters: Array(rows * cols).fill(""),
		clues: /* @__PURE__ */ new Map(),
		slots: []
	});
	const addArrow = (clues, k, arrow) => clues.set(k, /* @__PURE__ */ new Set([...clues.get(k) ?? [], arrow]));
	function place(state, word, r, c, dir) {
		const dr = dir === "v" ? 1 : 0;
		const dc = dir === "h" ? 1 : 0;
		const cr = r - dr;
		const cc = c - dc;
		if (!inside(cr, cc) || state.letters[at(cr, cc)]) return null;
		const arrow = dir === "h" ? "right" : "down";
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
		const next = {
			letters,
			clues,
			slots: [...state.slots, {
				word,
				r,
				c,
				dir,
				cr,
				cc,
				arrow
			}]
		};
		const keyOf = (d, r0, c0, len) => `${d}:${r0},${c0},${len}`;
		const runKeys = /* @__PURE__ */ new Set();
		const words = new Set(next.slots.map((x) => x.word));
		const known = new Set(next.slots.map((x) => keyOf(x.dir, x.r, x.c, x.word.length)));
		for (const d of ["h", "v"]) {
			const outer = d === "h" ? rows : cols;
			const inner = d === "h" ? cols : rows;
			for (let a = 0; a < outer; a++) {
				const cell = (x) => letters[d === "h" ? at(a, x) : at(x, a)];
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
					if (!valid(text) || words.has(text)) return null;
					const ar = d === "h" ? "right" : "down";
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
						arrow: ar
					});
					words.add(text);
				}
			}
		}
		for (const x of next.slots) if (!runKeys.has(keyOf(x.dir, x.r, x.c, x.word.length))) return null;
		if (bancoSet.size && doBanco(next) > Math.max(1, next.slots.length * cfg.maxBanco)) return null;
		for (const k of clues.keys()) if (letters[k]) return null;
		return {
			state: next,
			crossings,
			shared
		};
	}
	function moves(state, words, used, extra = []) {
		const options = [];
		const sample = [...shuffled(words).slice(0, cfg.sample), ...shuffled(extra).slice(0, extra.length ? cfg.sample : 0)];
		const add = (w, res) => {
			if (!res) return;
			const score = res.crossings * 2 + (res.shared ? 3 : 0) - w.length * .4 + (nameSet.has(w) ? NAME_WEIGHT : 0) - (bancoSet.has(w) ? 4 : 0) + rand() * 2;
			options.push({
				w,
				state: res.state,
				score
			});
		};
		for (const w of sample) {
			if (used.has(w)) continue;
			for (let i = 0; i < w.length; i++) for (let k = 0; k < rows * cols; k++) {
				if (state.letters[k] !== w[i]) continue;
				const r = Math.floor(k / cols);
				const c = k % cols;
				add(w, place(state, w, r - i, c, "v"));
				add(w, place(state, w, r, c - i, "h"));
			}
		}
		for (const w of sample.slice(0, Math.min(40, cfg.sample))) {
			if (used.has(w)) continue;
			for (let n = 0; n < 14; n++) add(w, place(state, w, Math.floor(rand() * rows), Math.floor(rand() * cols), rand() < .5 ? "h" : "v"));
		}
		return options.sort((a, b) => b.score - a.score);
	}
	const value = (s) => {
		const letters = s.letters.filter(Boolean).length;
		const dead = rows * cols - letters - s.clues.size;
		const banco = doBanco(s);
		return (s.slots.length - banco * (1 - cfg.wBanco)) * cfg.wSlots + letters * cfg.wLetters + s.slots.filter((x) => nameSet.has(x.word)).length * cfg.wNames - dead * cfg.wDead;
	};
	function build(words, extra = []) {
		let beam = [];
		const all4 = words.filter((w) => w.length >= 4);
		const names4 = all4.filter((w) => nameSet.has(w));
		const starters = names4.length && rand() < .7 ? names4 : all4;
		if (!starters.length) return null;
		for (let n = 0; n < 24 && beam.length < cfg.beam; n++) {
			const res = place(fresh(), pick(starters), 1 + Math.floor(rand() * (rows - 2)), 1 + Math.floor(rand() * (cols - 2)), rand() < .5 ? "h" : "v");
			if (res) beam.push(res.state);
		}
		let best = null;
		for (let step = 0; step < 30 && beam.length; step++) {
			const next = [];
			const seen = /* @__PURE__ */ new Set();
			for (const state of beam) {
				const used = new Set(state.slots.map((x) => x.word));
				for (const o of moves(state, words, used, extra).slice(0, cfg.perState)) {
					const key = o.state.slots.map((x) => `${x.word}@${x.r},${x.c},${x.dir}`).sort().join("|");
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
	function fechar(start, fillWords) {
		if (!fillWords.length || !cfg.maxFill) return start;
		const deadOf = (s) => rows * cols - s.letters.filter(Boolean).length - s.clues.size;
		let beam = [start];
		let best = start;
		for (let step = 0; step < cfg.maxFill && beam.length; step++) {
			const next = [];
			for (const state of beam) {
				const opts = moves(state, fillWords, new Set(state.slots.map((x) => x.word)));
				for (const o of opts.filter((o) => deadOf(o.state) < deadOf(state)).sort((a, b) => deadOf(a.state) - deadOf(b.state)).slice(0, cfg.perState)) next.push(o.state);
			}
			next.sort((a, b) => deadOf(a) - deadOf(b));
			beam = next.slice(0, cfg.beam);
			if (beam[0] && deadOf(beam[0]) < deadOf(best)) best = beam[0];
		}
		return best;
	}
	/** Casas mortas concentradas: em cada linha e coluna, as que passam de 3 (faixa cinza). */
	const bands = (s) => {
		const dead = (r, c) => !s.letters[r * cols + c] && !s.clues.has(r * cols + c);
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
	return {
		build,
		value,
		fechar,
		bands
	};
}
/** Entradas que cabem numa grade rows×cols: a casa de pista ocupa uma casa da linha ou coluna. */
const cabem = (entries, rows, cols) => entries.filter((e) => e.palavra.length >= 2 && e.palavra.length <= Math.max(rows, cols) - 1);
/**
* Monta uma grade do tema. Faz `tries` tentativas e fica com a mais cheia (mais palavras, mais
* letras, mais nomes do tema); devolve `null` se nenhuma chegar a `minWords` palavras. `evitar`:
* conjuntos de palavras das grades anteriores do tema, para a grade nova não repetir as mesmas.
*/
function montarGrade(entries, opts) {
	const { rows, cols, minWords, tries = 60 } = opts;
	const list = cabem(entries, rows, cols);
	const rand = rng(opts.seed);
	const cfg = {
		...AJUSTES,
		...opts.ajustes
	};
	const temaWords = new Set(list.map((e) => e.palavra));
	const bancoList = cabem(opts.banco ?? [], rows, cols).filter((e) => !temaWords.has(e.palavra));
	const bancoSet = new Set(bancoList.map((e) => e.palavra));
	const { build, value, fechar, bands } = montador(rows, cols, list, rand, cfg, bancoSet);
	const words = list.map((e) => e.palavra).filter((w) => w.length >= (cfg.use2 ? 2 : 3));
	const before = (opts.evitar ?? []).map((g) => new Set(g));
	const repeats = (ws) => before.length ? Math.max(...before.map((g) => ws.filter((w) => g.has(w)).length / ws.length)) : 0;
	let best = null;
	for (let t = 0; t < tries; t++) {
		const s = build(words, [...bancoSet]);
		if (!s || s.slots.length < minWords) continue;
		const score = (value(s) - bands(s) * cfg.wBand) * (1 - .6 * repeats(s.slots.map((x) => x.word)));
		if (!best || score > best.score) best = {
			s,
			score
		};
	}
	if (!best) return null;
	best = {
		...best,
		s: fechar(best.s, [...words.filter((w) => w.length <= 4), ...bancoList.filter((e) => e.palavra.length <= 4).map((e) => e.palavra)])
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
			const e = byWord.get(x.word);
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
				...e.dica && { dica: e.dica }
			};
		})
	};
}
/** Id de um tema novo, único no aparelho. */
const novoTemaId = (nome, now = Date.now()) => `ia-${slugTema(nome).slice(0, 24)}-${now.toString(36)}`;
/** Id de uma grade do tema: "casual-ia-<tema>-<n>" (conta como partida do Casual). */
const gradeId = (tema, n) => `${TEMA_IA_PREFIX}${tema.id.slice(3)}-${n}`;
/** O tema de uma grade, pelo id da grade. */
const temaDaGrade = (temas, puzzleId) => puzzleId?.startsWith("casual-ia-") ? temas.find((t) => t.grades.some((g) => g.id === puzzleId)) : void 0;
/**
* O banco que entra nas grades do tema: as palavras de 2 letras (a cola dos cruzamentos) e as que o
* Jev deu como do tema no servidor. Tema sem essa lista (antigo, ou o Jev falhou) usa só as de 2.
*/
const bancoDoTema = (banco, aprovadas) => {
	const ok = new Set(aprovadas ?? []);
	return (banco ?? []).filter((e) => e.palavra.length === 2 || ok.has(e.palavra));
};
/** Banco do idioma (src/game/bancoTema, gerado por scripts/gerar-banco-tema.mjs): [palavra, pista]. */
const bancoDe = (pares) => pares.map(([palavra, pista]) => ({
	palavra,
	tipo: "palavra",
	pista
}));
/**
* Monta e guarda uma grade nova do tema (no começo da lista; as mais antigas saem). `null` quando a
* lista não rende grade nesse tamanho.
*/
function novaGrade(tema, size, seed, tries, banco) {
	const spec = TEMA_IA_SIZES.find((s) => s.id === size);
	const n = Math.max(0, ...tema.grades.map((g) => Number(g.id.split("-").pop()) || 0)) + 1;
	const evitar = tema.grades.map((g) => g.words.map((w) => w.answer));
	let grade = null;
	for (let round = 0; round < 4 && !grade; round++) grade = montarGrade(tema.palavras, {
		id: gradeId(tema, n),
		rows: spec.rows,
		cols: spec.cols,
		minWords: round < 3 ? spec.minWords : spec.minWords - 1,
		seed: seed + round * 7919,
		tries,
		evitar,
		banco
	});
	if (!grade) return null;
	return {
		grade,
		tema: {
			...tema,
			grades: [grade, ...tema.grades].slice(0, GRADES_GUARDADAS)
		}
	};
}
export { AJUSTES, TEMA_IA_PER_DAY, TEMA_IA_PREFIX, TEMA_IA_PRICE, TEMA_IA_SIZES, TEMA_MAX_CHARS, bancoDe, bancoDoTema, cabem, gradeId, limparTema, montarGrade, novaGrade, novoTemaId, rng, slugTema, temaDaGrade };
