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
export function langOf(l: unknown): "pt" | "es" | "en" | "fr";
export function limparTema(texto: unknown): string;
export function slugTema(texto: unknown): string;
export function chaveTema(texto: unknown, lang?: string): string;
export function chavesTema(texto: unknown, lang?: string): string[];
export const GRADES_MIN: number;
export const REPETE_MAX: number;
export const FALTAS_GRADE: Record<string, number>;
export function contarGrades(
  palavras: EntradaIA[],
  alvo?: number,
  tries?: number,
  banco?: EntradaIA[],
): Record<string, number>;
export function bancoServidor(lang: string): EntradaIA[];
export const JEV_BANCO_MIN: number;
export const JEV_BANCO_LOTE: number;
export function pedidosBancoJev(
  tema: string,
  palavras: { palavra: string; pista: string }[],
  lang: string,
): { model: string; state: unknown; questions: Record<string, unknown> }[];
export function bancoDoTemaJev(
  tema: string,
  lang: string,
  askJev: (pedido: unknown) => Promise<unknown>,
  excluir?: string[],
  warn?: (msg: string, data: unknown) => void,
): Promise<{ palavras: string[]; chamadas: number; input: number } | null>;
export function bancoParaGrade(
  lang: string,
  aprovadas: string[] | null | undefined,
): EntradaIA[];
export function fechaGrades(
  grades: Record<string, number>,
  alvo?: number,
): boolean;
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
export type Removida = { palavra: string; motivo: string };
export type Corrigida = { palavra: string; antes: string; pista: string };
export function aplicarRevisao(
  palavras: EntradaIA[],
  texto: string,
  lang: string,
): {
  palavras: EntradaIA[];
  removidas: Removida[];
  corrigidas: Corrigida[];
} | null;
export type Resposta = { text: string; input: number; output: number };
export function gerarTema(
  pedido: string,
  lang: string,
  ask: (pedido: unknown, ms?: number) => Promise<Resposta>,
  warn?: (msg: string, data: unknown) => void,
  jev?: unknown,
  bancoJev?: ((pedido: unknown) => Promise<unknown>) | null,
): Promise<{
  tema: string;
  aviso: string;
  palavras: EntradaIA[];
  geradas: number;
  removidas: Removida[];
  corrigidas: Corrigida[];
  grades: Record<string, number>;
  completadas: number;
  banco: string[] | null;
  jevBanco: { chamadas: number; input: number } | null;
  tokens: { input: number; output: number };
}>;
export function filtrarEntradas(palavras: unknown, lang: string): EntradaIA[];
export function lerResposta(
  texto: string,
  lang: string,
): { tema: string; aviso: string; palavras: EntradaIA[] } | null;
export const JEV_URL: string;
export const JEV_MODEL: string;
export const JEV_TEMA_MIN: number;
export const JEV_PISTA_MIN: number;
export const JEV_LOTE: number;
export type NotaJev = {
  palavra: string;
  tema: number | null;
  pista: number | null;
  refeita?: boolean;
};
export function pedidosJev(
  tema: string,
  palavras: EntradaIA[],
  lang: string,
): { model: string; state: unknown; questions: Record<string, unknown> }[];
export function notasJev(
  palavras: EntradaIA[],
  respostas: unknown[],
): NotaJev[];
export function separarJev(
  palavras: EntradaIA[],
  notas: NotaJev[],
  temaMin?: number,
  pistaMin?: number,
): { fora: EntradaIA[]; pistaRuim: EntradaIA[] };
export function revisarComJev(
  tema: string,
  lang: string,
  palavras: EntradaIA[],
  ask: (pedido: unknown, ms?: number) => Promise<Resposta>,
  askJev: (pedido: unknown) => Promise<unknown>,
  opts?: { temaMin?: number; pistaMin?: number },
): Promise<{
  palavras: EntradaIA[];
  removidas: Removida[];
  corrigidas: Corrigida[];
  novas: string[];
  recusadas: string[];
  notas: NotaJev[];
  tokens: { input: number; output: number };
}>;
