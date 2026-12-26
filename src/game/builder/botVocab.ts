/**
 * Vocabulário do bot: só palavras comuns da língua da partida (o catálogo curado das fases +
 * palavras curtas do dia a dia + os plurais delas), sempre conferidas no dicionário completo.
 * O jogador continua podendo jogar qualquer palavra do dicionário; o bot não joga raridades,
 * abreviações nem formas verbais estranhas.
 */
import { buildDawg } from "./dawg";
import { DawgValidator } from "./dictionary";
import type { BuilderLang, WordValidator } from "./types";

/** Palavras curtas e comuns (importantes nos cruzamentos), por idioma. */
export const SHORT_WORDS: Record<BuilderLang, string> = {
  pt: `AO AOS AS OS DA DE DO DAS DOS EM NA NO NAS NOS UM UMA UNS UMAS EU TU ELE ELA ELES ELAS VOS
    SE ME TE LHE JA LA SO MAS MAIS NEM QUE SIM NAO PE FE CHA PA MAR SOL LUA RIO MEU TEU SEU SUA TUA
    PAI MAE AVO VOU VAI VAO VER DAR SER TER LER RIR IR OI AI ATE COM SEM POR PRA DIA MES ANO REI LEI
    BOI GATO RATO CAO PAO MEL SAL CEU MAO ELO ASA OVO UVA ROSA DOR COR AMOR LAR MEIA TIO TIA VOZ PAZ
    LUZ NOZ FIM BOM BOA MAU MA OLA ALI AQUI LA CA TAL QUAL ERA SAO ESTA ESSE ISSO TUDO NADA`,
  es: `EL LA LO LOS LAS UN UNA UNOS UNAS DE DEL EN CON POR SIN SU SUS MI MIS TU TUS YO NO SI YA ES
    SE TE ME LE NOS OS AL VER DAR SER IR MAR SOL PAN PIE DIA MES REY LEY OJO OSO AVE UVA ORO MAS
    CASA AMOR LUZ PAZ VOZ FIN BIEN MAL SAL MIEL RIO TIO TIA HOY AHI ALLI AQUI QUE CON PARA ERA SON`,
  en: `AN AS AT BE BY DO GO HE HI IF IN IS IT ME MY NO OF ON OR OX SO TO UP US WE AM AH OH YES THE
    AND ARE BUT CAN CAT DOG SUN SEA SKY RED BIG FUN RUN SIT EAT TEA EGG ICE OWL BEE COW PIG HAT CAR
    BUS BED BOX TOY KEY MAP PEN CUP ART BOY MAN DAY WAY ALL ONE TWO TEN HOT OLD NEW OUR YOU HER HIS`,
  fr: `LE LA LES UN UNE DES DE DU AU AUX EN ET OU SI NE NI ON IL ILS JE TU ME TE SE CE CES MA TA SA
    MON TON SON MES TES SES NOS VOS OUI NON PAR SUR EST ONT ICI QUI QUE MOI TOI LUI EUX AMI AIR EAU
    FEU MER SOL RUE ROI VIE NEZ DOS LIT SAC BUS CLE THE RIZ SEL JUS BOL POT JEU ART AGE AN ANS MOT
    NOM BON BAS DUR SEC PUR VIF MUR NID OIE ANE RAT COQ PIE LAC ILE PRE BLE ETE MAI SUD FIN BUT`,
};

/** Plurais simples que o dicionário aceita (S / ES; no português também L → IS e M → NS; no francês também X). */
function plurals(lang: BuilderLang, w: string): string[] {
  const out = [`${w}S`, `${w}ES`];
  if (lang === "fr") out.push(`${w}X`);
  if (lang === "pt") {
    if (w.endsWith("L")) out.push(`${w.slice(0, -1)}IS`);
    if (w.endsWith("M")) out.push(`${w.slice(0, -1)}NS`);
  }
  return out;
}

/** Lista final do bot: base + curtas + plurais, só o que o dicionário completo aceita. */
export function botWordList(
  lang: BuilderLang,
  base: string[],
  full: WordValidator,
): string[] {
  const set = new Set<string>();
  for (const w of [
    ...base,
    ...SHORT_WORDS[lang].split(/\s+/).filter(Boolean),
  ]) {
    if (full.has(w)) set.add(w);
    for (const p of plurals(lang, w))
      if (p.length <= 15 && full.has(p)) set.add(p);
  }
  return [...set].sort();
}

export const botValidator = (words: string[], version: string) =>
  new DawgValidator(buildDawg(words), `${version}+bot`);
