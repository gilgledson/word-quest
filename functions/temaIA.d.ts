/** Tipos das regras do Crie seu tema (functions/temaIA.js). */
export interface EntradaIA {
  palavra: string;
  tipo: "palavra" | "nome" | "sigla";
  pista: string;
  dica?: string;
}
export const TEMA_MODEL: string;
export const TEMAS_POR_DIA: number;
export const TEMA_MAX_CHARS: number;
export const MAX_LEN: number;
export const MIN_ENTRADAS: number;
export const CACHE_MS: number;
export const SYSTEM: string;
export const SCHEMA: Record<string, unknown>;
export function langOf(l: unknown): "pt" | "es" | "en";
export function limparTema(texto: unknown): string;
export function slugTema(texto: unknown): string;
export function strip(s: string): string;
export function dayKey(now?: number): string;
export function pedidoIA(
  tema: string,
  lang: string,
): { model: string; input: string; instructions: string } & Record<
  string,
  unknown
>;
export const SYSTEM_CURTAS: string;
export function pedidoCurtas(
  tema: string,
  lang: string,
): { model: string; input: string; instructions: string } & Record<
  string,
  unknown
>;
export function juntarCurtas(
  palavras: EntradaIA[],
  curtas: EntradaIA[] | undefined,
  lang: string,
): EntradaIA[];
export const SYSTEM_REVISAO: string;
export function pedidoRevisao(
  tema: string,
  palavras: EntradaIA[],
  lang: string,
): { model: string; input: string; instructions: string } & Record<
  string,
  unknown
>;
export function aplicarRevisao(
  palavras: EntradaIA[],
  texto: string,
): { palavras: EntradaIA[]; removidas: string[] } | null;
export function filtrarEntradas(palavras: unknown, lang: string): EntradaIA[];
export function lerResposta(
  texto: string,
  lang: string,
): { tema: string; aviso: string; palavras: EntradaIA[] } | null;
