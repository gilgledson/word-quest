// Deriva a lista de palavras (sem acentos, 2–9 letras) a partir de um dicionário Hunspell, expandindo
// os afixos do .aff (o .dic só traz lemas; "casa", "mesa" etc. vêm das regras).
// Português: VERO (pt_BR). Espanhol (`--lang es`): RLA-ES (es_MX), com o Ñ mantido como letra.
// Francês (`--lang fr`): Grammalecte (fr_FR/dictionaries/fr.dic e fr.aff, MPL 2.0), que usa marcas de
// dois caracteres (`FLAG long`) e radicais que só valem flexionados (`NEEDAFFIX`); Œ vira OE e Æ vira AE.
// Uso: node scripts/build-dictionary.mjs [--lang es] [--max 15] <dic> <aff> [saida]
// O dicionário bruto e a lista expandida NÃO entram no repositório (ver scripts/README.md).
import fs from "node:fs";
import path from "node:path";
import { LANG, scriptData, strip } from "./lib/lang.mjs";

const flagArgs = ["--lang", "--max"];
// Construtor de Palavras: sem as abreviações (o VERO traz "fev." e também "fev" sem o ponto).
const NO_ABBREV = process.argv.includes("--sem-abrev");
const args = process.argv
  .slice(2)
  .filter(
    (a, i, all) =>
      a !== "--sem-abrev" &&
      !flagArgs.includes(a) &&
      !flagArgs.includes(all[i - 1]),
  );
// Tamanho máximo das formas: 9 para as fases (padrão); o Construtor de Palavras usa --max 15.
const maxAt = process.argv.indexOf("--max");
const MAX = maxAt >= 0 ? Number(process.argv[maxAt + 1]) : 9;
const [dicPath, affPath, output = path.join(scriptData, "dictionary.txt")] =
  args;
if (!dicPath || !affPath) {
  console.error(
    "Uso: node scripts/build-dictionary.mjs [--lang es] <dic> <aff> [saida]",
  );
  process.exit(1);
}
const BLOCKED_BY_LANG = {
  pt: "porra caralho puta puto merda foder fodido buceta cu cuzao viado bicha boceta pinto piroca punheta cacete bosta xoxota rola estupro nazismo",
  es: "puta puto putas putos putita mierda joder jodido jodida coño cojones cojon verga vergas pinche pendejo pendeja pendejos culero culera culo culos chingar chingada chingado chinga mamon mamona marica maricon maricona maricones polla pollas zorra zorras cabron cabrona cabrones carajo concha conchas pija pijas pajero pajera paja ojete orto choto chota boludo boluda pelotudo pelotuda huevon huevona gilipollas follar follando follada culiar culiao malparido malparida gonorrea hijueputa violar violacion violador nazi nazis porno puton putero",
  fr: "putain pute putes merde merdes merdique bordel connard connards connasse connasses con cons conne connes couille couilles couillon bite bites chatte chattes cul culs encule encules enculer nique niquer niquent baiser baise baisent salope salopes salaud salauds pede pedes pedale tapette tapettes gouine gouines negre negres negresse bougnoule youpin youpine bicot chier chie chiasse chiotte chiottes foutre branler branlette branleur petasse poufiasse pouffiasse trouduc viol viols violer violeur violeurs nazi nazis nazisme porno pornos",
};
const BLOCKED = new Set((BLOCKED_BY_LANG[LANG] ?? "").split(" "));

// --- afixos ---------------------------------------------------------------
let LONG_FLAGS = false;
let NEED_AFFIX = "";
/** Marcas de uma entrada: um caractere cada, ou dois com `FLAG long` (francês). */
const splitFlags = (text) =>
  LONG_FLAGS ? (text.match(/../gu) ?? []) : [...text];
const rules = { SFX: new Map(), PFX: new Map() }; // flag -> { cross, list: [{strip, add, cont, re}] }
const aff = fs.readFileSync(affPath, "utf8").replace(/^﻿/, "").split("\n");
for (const line of aff) {
  const p = line.trim().split(/\s+/);
  if (p[0] === "FLAG") LONG_FLAGS = p[1] === "long";
  if (p[0] === "NEEDAFFIX") NEED_AFFIX = p[1];
  if (p[0] !== "SFX" && p[0] !== "PFX") continue;
  const [kind, flag] = p;
  if (p[2] === "Y" || p[2] === "N") {
    rules[kind].set(flag, { cross: p[2] === "Y", list: [] });
    continue;
  }
  const group = rules[kind].get(flag);
  if (!group) continue;
  const [, , stripText, addText, cond = "."] = p;
  const [add, cont = ""] = addText.split("/");
  group.list.push({
    strip: stripText === "0" ? "" : stripText,
    add: add === "0" ? "" : add,
    cont: splitFlags(cont),
    re:
      cond === "."
        ? null
        : new RegExp(kind === "SFX" ? `(?:${cond})$` : `^(?:${cond})`),
  });
}
const applySuffix = (word, flags, depth, out) => {
  for (const f of flags) {
    const group = rules.SFX.get(f);
    if (!group) continue;
    for (const r of group.list) {
      if (r.re && !r.re.test(word)) continue;
      if (r.strip && !word.endsWith(r.strip)) continue;
      const next = word.slice(0, word.length - r.strip.length) + r.add;
      out.push([next, group.cross]);
      if (depth > 0 && r.cont.length) applySuffix(next, r.cont, depth - 1, out);
    }
  }
};
const applyPrefix = (word, flags, out) => {
  for (const f of flags) {
    const group = rules.PFX.get(f);
    if (!group) continue;
    for (const r of group.list) {
      if (r.re && !r.re.test(word)) continue;
      if (r.strip && !word.startsWith(r.strip)) continue;
      out.push(r.add + word.slice(r.strip.length));
    }
  }
};

// --- expansão ---------------------------------------------------------------
const words = new Set();
const keep = (w) => {
  if (w !== w.toLowerCase()) return;
  const s = strip(w).replace(/œ/g, "oe").replace(/æ/g, "ae");
  if (
    s.length >= 2 &&
    s.length <= MAX &&
    /^[a-zñ]+$/.test(s) &&
    !BLOCKED.has(s)
  )
    words.add(s.toUpperCase());
};
const lines = fs
  .readFileSync(dicPath, "utf8")
  .replace(/^﻿/, "")
  .split("\n")
  .slice(1);
/**
 * Abreviações do dicionário ("fev.", "adj."). Só sai a forma SEM ponto que é idêntica à abreviação
 * e não tem regras de flexão ("fev", "jan"); palavras de verdade com a mesma grafia sem acento
 * continuam ("pé" × "pe.", "sol/…" × "sol.", "pá" × "pa.").
 */
const ABBREV = new Set(
  NO_ABBREV
    ? lines
        .map((l) => l.trim().split("/")[0])
        .filter((w) => /^[^.\s]+\.$/.test(w))
        .map((w) => w.slice(0, -1).toLowerCase())
    : [],
);
for (const line of lines) {
  const [stem, flagText = ""] = line.trim().split(/\s/)[0].split("/");
  if (!stem || stem !== stem.toLowerCase()) continue; // maiúscula = nome próprio/sigla
  // abreviação sem o ponto e sem flexões (ex.: "fev"): não é palavra
  if (!flagText && ABBREV.has(stem)) continue;
  const flags = splitFlags(flagText);
  // Radical que só existe flexionado (NEEDAFFIX): não entra sozinho.
  if (!NEED_AFFIX || !flags.includes(NEED_AFFIX)) keep(stem);
  const suffixed = [];
  applySuffix(stem, flags, 1, suffixed);
  for (const [w] of suffixed) keep(w);
  const prefixed = [];
  applyPrefix(stem, flags, prefixed);
  for (const w of prefixed) keep(w);
  for (const [w, cross] of suffixed)
    if (cross) {
      const both = [];
      applyPrefix(w, flags, both);
      for (const x of both) keep(x);
    }
}
fs.mkdirSync(output.replace(/[/\\][^/\\]+$/, ""), { recursive: true });
fs.writeFileSync(output, [...words].sort().join("\n") + "\n");
const byLength = {};
for (const w of words) byLength[w.length] = (byLength[w.length] ?? 0) + 1;
console.log(`${words.size} formas`, byLength);
