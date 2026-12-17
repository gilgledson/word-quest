/**
 * Mensagens rápidas do duelo entre pessoas: só frases e emojis prontos (sem texto livre, então não há
 * o que moderar). Vai para o servidor só o id; cada aparelho mostra no próprio idioma. Referência:
 * docs/referencias/rivais-recentes-mensagens-chatgpt.png.
 */

export const CHAT_PHRASES = [
  "boa",
  "uau",
  "quase",
  "suavez",
  "revanche",
  "valeu",
] as const;
export const CHAT_EMOJIS = {
  palmas: "👏",
  riso: "😂",
  surpresa: "😮",
  fogo: "🔥",
  aperto: "🤝",
} as const;
export type ChatPhrase = (typeof CHAT_PHRASES)[number];
export type ChatEmoji = keyof typeof CHAT_EMOJIS;
export type ChatId = ChatPhrase | ChatEmoji;

const IDS = new Set<string>([...CHAT_PHRASES, ...Object.keys(CHAT_EMOJIS)]);
export const isChatId = (id: unknown): id is ChatId =>
  typeof id === "string" && IDS.has(id);
export const isEmoji = (id: ChatId): id is ChatEmoji => id in CHAT_EMOJIS;

/** A última mensagem de cada jogador na sala (`rooms/<código>/chat/<uid>`). */
export interface ChatLine {
  m: string;
  at: number;
}

/** Intervalo mínimo entre duas mensagens do mesmo jogador. */
export const CHAT_GAP_MS = 4_000;
/** Quanto tempo o balão fica na tela. */
export const CHAT_SHOW_MS = 4_000;
/**
 * Mensagem que já estava na sala quando a tela abriu: aparece se for desta janela (o duelo por turnos
 * deixa o "Boa jogada!" esperando quem volta ao app); mais velha que isso, fica de fora.
 */
export const CHAT_FRESH_MS = 30 * 60_000;

/** Pode mandar outra agora? */
export const canSay = (last: number | undefined, now = Date.now()) =>
  !last || now - last >= CHAT_GAP_MS;
