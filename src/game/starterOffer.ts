/**
 * Oferta de início como promoção: um prazo de verdade e o preço "normal" riscado.
 *
 * Prazo: a oferta vale por {@link OFFER_MS} a partir da primeira vez que o jogador a vê (no banner
 * da tela inicial ou na lista de pacotes) e depois some de vez. O prazo é guardado no jogador (e na
 * nuvem), então não recomeça ao fechar o app nem ao trocar de aparelho: a urgência é real.
 *
 * Preço normal: quanto as moedas da oferta custariam no pacote comum de 400, na moeda do jogador. A
 * Play só manda o preço já formatado ("R$ 4,99", "ARS 1.400,00", "₹10.00", "CLP 1.100"), então o
 * número é lido do texto e o resultado é escrito no mesmo formato.
 */
import type { Player } from "../services/repository";

/** Quanto tempo a oferta fica de pé depois de vista pela primeira vez. */
export const OFFER_MS = 48 * 60 * 60 * 1000;

/** A oferta já foi vista e o prazo acabou. */
export const offerExpired = (p: Player, now = Date.now()) =>
  p.offerUntil !== undefined && now >= p.offerUntil;

/** Marca o começo do prazo (só na primeira vez; depois não muda). */
export const startOffer = (p: Player, now = Date.now()): Player =>
  p.offerUntil !== undefined ? p : { ...p, offerUntil: now + OFFER_MS };

/** Tempo que falta, como "47:59:59" (horas, minutos e segundos). */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

interface Money {
  value: number;
  /** Casas decimais do texto (0 em "CLP 1.100", 2 em "R$ 4,99"). */
  decimals: number;
  /** Separador decimal e de milhar usados no texto. */
  dec: string;
  thou: string;
  /** O texto antes e depois do número ("R$ ", "", " €"...). */
  before: string;
  after: string;
}

/** Lê o número de um preço formatado pela Play. Sem número, `undefined`. */
export function parsePrice(text: string): Money | undefined {
  const m = /\d(?:[\d.,   ]*\d)?/.exec(text);
  if (!m) return undefined;
  const raw = m[0];
  const digits = raw.replace(/[^\d.,]/g, "");
  const last = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","));
  // Separador seguido de 1 ou 2 algarismos é decimal ("4,99", "1.5"); de 3, é de milhar ("1.100").
  const tail = last >= 0 ? digits.length - last - 1 : 0;
  const hasDecimals = last >= 0 && tail > 0 && tail <= 2;
  const dec = hasDecimals ? digits[last] : digits.includes(",") ? "." : ",";
  const thou =
    (hasDecimals ? digits.slice(0, last) : digits).match(/[.,]/)?.[0] ??
    (/[   ]\d{3}/.test(raw) ? " " : dec === "," ? "." : ",");
  const whole = (hasDecimals ? digits.slice(0, last) : digits).replace(
    /[.,]/g,
    "",
  );
  const frac = hasDecimals ? digits.slice(last + 1) : "";
  const value = Number(`${whole}.${frac || "0"}`);
  if (!Number.isFinite(value)) return undefined;
  return {
    value,
    decimals: frac.length,
    dec,
    thou,
    before: text.slice(0, m.index),
    after: text.slice(m.index + raw.length),
  };
}

/** Escreve `value` no formato de `like` (mesmos símbolos, separadores e casas decimais). */
export function formatLike(like: Money, value: number): string {
  const scale = 10 ** like.decimals;
  const fixed = (Math.round(value * scale + 1e-9) / scale).toFixed(
    like.decimals,
  );
  const [whole, frac] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, like.thou);
  return `${like.before}${grouped}${frac ? like.dec + frac : ""}${like.after}`;
}

/**
 * Preço normal das moedas da oferta (no pacote comum) e o desconto em %. `undefined` quando não
 * dá para ler os preços ou quando a oferta não sai mais barata (não se mostra desconto que não há).
 */
export function starterDeal(
  offerPrice: string | undefined,
  offerCoins: number,
  basePrice: string | undefined,
  baseCoins: number,
): { regular: string; off: number } | undefined {
  if (!offerPrice || !basePrice) return undefined;
  const offer = parsePrice(offerPrice);
  const base = parsePrice(basePrice);
  if (!offer || !base || base.value <= 0) return undefined;
  const regular = (base.value * offerCoins) / baseCoins;
  const off = Math.floor((1 - offer.value / regular) * 100);
  if (off < 10) return undefined;
  return { regular: formatLike(base, regular), off };
}
