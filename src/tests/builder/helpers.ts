import fs from "node:fs";
import path from "node:path";
import { buildDawg } from "../../game/builder/dawg";
import { DawgValidator, ListValidator } from "../../game/builder/dictionary";
import { cellKey, emptyBoard } from "../../game/builder/board";
import { letterPoints } from "../../game/builder/config";
import type { Board, Tile } from "../../game/builder/types";

export const WORDS_PT =
  `CASA CASAS AMOR AMORA RATO RATOS SOL SOLA SOLO MAR MARES FLOR FLORES GIRASSOL
ASA ASAS AS AO OS OI LA LAS LO RA RE SE SER ARO AROS ORA ORAS ROSA ROSAS SACO SACOS COSA
MESA MESAS ESA ESSE ESTE TESE SETA SETAS TETO DOR DORES COR CORES ATO ATOS TO TA ME TE
LOTE LOTES TELA TELAS MOLA MOLAS LAMA LAMAS CAMA CAMAS AMA AMAS MALA MALAS SALA SALAS
CASO CASOS OCA OCAS RIO RIOS RIA AI ELA ELE ELES ELAS DE DA DO DAS DOS NO NA OU EU
CAOS LEAO SAL SAIA SAI SAIR RIR RIA LER LEI REI REIS MEU TEU SEU SUA TUA NUA RUA RUAS
ATAR AMAR AMARA SOMA SOMAS MAS MAL MOL TAL TOM SOM DOM COM SEM TEM NEM BEM`.split(
    /\s+/,
  );

export const list = () => new ListValidator(WORDS_PT, "teste-1");
export const dawgDict = (words = WORDS_PT, version = "teste-1") =>
  new DawgValidator(buildDawg([...new Set(words)].sort()), version);

let n = 0;
export const tile = (letter: string): Tile => ({
  id: `x${n++}`,
  letter,
  points: letterPoints("pt", letter),
});

/**
 * Tabuleiro a partir de linhas de texto ("." = vazio). Casas especiais opcionais.
 */
export function boardFrom(
  rows: string[],
  size = 11,
  premiums: Board["premiums"] = {},
): Board {
  const b = emptyBoard(size, "none");
  b.premiums = premiums;
  rows.forEach((line, r) =>
    [...line].forEach((ch, c) => {
      if (ch !== "." && ch !== " ") b.tiles[cellKey(r, c)] = tile(ch);
    }),
  );
  return b;
}

/** Dicionário publicado de um idioma, quando gerado nesta máquina (não vai para o git: ver .gitignore). */
export function realDict(lang: string): DawgValidator | null {
  const dir = path.join("content", "hosting", "dict", lang);
  if (!fs.existsSync(path.join(dir, "manifest.json"))) return null;
  const m = JSON.parse(
    fs.readFileSync(path.join(dir, "manifest.json"), "utf8"),
  );
  const buf = fs.readFileSync(path.join(dir, `${m.version}.dawg`));
  return new DawgValidator(
    new Uint32Array(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ),
    m.version,
  );
}
