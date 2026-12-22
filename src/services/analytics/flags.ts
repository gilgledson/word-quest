/**
 * Feature flags tipadas do PostHog (docs/posthog/README.md, "Flags e experimentos").
 *
 * DESLIGADAS: sem `VITE_POSTHOG_FEATURE_FLAGS_ENABLED=1` (e sem a coleta liberada) toda flag vale o
 * padrão local abaixo — que é o comportamento atual do jogo. Nenhuma tela lê estas flags ainda.
 *
 * Regras:
 * - o valor de cada flag é decidido UMA vez por abertura do app e fica congelado (não muda no meio
 *   de uma partida nem do tutorial, mesmo que o painel mude);
 * - espera no máximo `FLAG_WAIT_MS` pelo servidor; sem resposta (offline, cota, erro), padrão local;
 * - valor de tipo errado no painel é ignorado (padrão local);
 * - a exposição (`$feature_flag_called`) só é registrada quando a tela usa o valor de fato
 *   (`flagExposure`), não ao ler;
 * - flag de cliente não é segurança: nada de economia, compra ou permissão depende dela.
 *
 * As chaves de controle remoto que já existem (`content/flags.json`, services/featureFlags.ts)
 * continuam sendo o lugar das chaves de emergência; não se usa o PostHog para a mesma função.
 */
export const FLAG_DEFAULTS = {
  "new-tutorial": false,
  "simplified-first-match": false,
  "new-result-screen": false,
  "new-daily-reward": false,
  "adaptive-difficulty": false,
  /** Variante: "off" | "10s" | "20s" | "30s" (dica automática após inatividade). */
  "automatic-hint": "off",
  "new-game-layout": false,
  "improved-rematch": false,
} as const satisfies Record<string, boolean | string>;

export type FlagKey = keyof typeof FLAG_DEFAULTS;
type FlagValue<K extends FlagKey> = (typeof FLAG_DEFAULTS)[K] extends boolean
  ? boolean
  : string;

export const FLAG_WAIT_MS = 1500;

export interface FlagSource {
  ready(cb: () => void): void;
  value(key: string): boolean | string | undefined;
  exposure(key: string): void;
}

let source: FlagSource | undefined;
let frozen: Partial<Record<FlagKey, boolean | string>> | undefined;
let settled: Promise<void> | undefined;
let markSettled: (() => void) | undefined;
const exposed = new Set<string>();

/** Chamado pelo SDK quando as flags estão ligadas (posthogSdk.ts). */
export function setFlagSource(s: FlagSource) {
  source = s;
  s.ready(() => {
    if (!frozen) freeze();
  });
}

function validated<K extends FlagKey>(key: K, raw: unknown): FlagValue<K> {
  const fallback = FLAG_DEFAULTS[key];
  return (typeof raw === typeof fallback ? raw : fallback) as FlagValue<K>;
}

function freeze() {
  frozen = {};
  for (const key of Object.keys(FLAG_DEFAULTS) as FlagKey[]) {
    let raw: unknown;
    try {
      raw = source?.value(key);
    } catch {
      raw = undefined;
    }
    frozen[key] = validated(key, raw);
  }
  markSettled?.();
}

/**
 * Espera as flags (no máximo `FLAG_WAIT_MS`) e congela os valores desta abertura. Não bloqueia o
 * carregamento: chame sem `await` na abertura e só aguarde onde a tela precisa decidir.
 */
export function settleFlags(waitMs = FLAG_WAIT_MS): Promise<void> {
  settled ??= new Promise<void>((resolve) => {
    markSettled = resolve;
    if (frozen) return resolve();
    setTimeout(() => {
      if (!frozen) freeze();
    }, waitMs);
  });
  return settled;
}

/** Valor congelado da flag (antes de congelar: o padrão local). */
export function flag<K extends FlagKey>(key: K): FlagValue<K> {
  return validated(key, frozen?.[key]);
}

/** A tela usou a variante: registra a exposição uma vez por abertura (experimentos). */
export function flagExposure(key: FlagKey) {
  if (exposed.has(key) || !source) return;
  exposed.add(key);
  try {
    source.exposure(key);
  } catch {
    /* sem exposição: o experimento só perde essa pessoa */
  }
}

export function resetFlagsForTests() {
  source = undefined;
  frozen = undefined;
  settled = undefined;
  markSettled = undefined;
  exposed.clear();
}
