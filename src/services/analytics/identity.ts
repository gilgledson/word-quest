/**
 * Identidade no PostHog (docs/posthog/README.md, "Identidade").
 *
 * - Visitante: o ID anônimo é o do próprio PostHog, guardado no localStorage do jogo. NÃO é o
 *   `wq-anon` (o código do aparelho no GA4/Clarity): esse não muda ao sair da conta, então usá-lo
 *   como ID faria o próximo visitante do aparelho herdar a pessoa anterior.
 * - Conta Google ligada: `p_` + 32 hex do SHA-256 de "wordquest:<uid>" — pseudônimo estável, sem
 *   e-mail e sem o uid original.
 * - Sair da conta ou trocar de conta: `reset()` antes de qualquer evento novo, para nada do que vem
 *   depois ficar na pessoa anterior.
 */
export const PSEUDONYM_PREFIX = "p_";

export async function pseudonymOf(uid: string): Promise<string | undefined> {
  const subtle = globalThis.crypto?.subtle;
  if (!uid || !subtle) return undefined;
  try {
    const bytes = new TextEncoder().encode(`wordquest:${uid}`);
    const hash = new Uint8Array(await subtle.digest("SHA-256", bytes));
    const hex = Array.from(hash.slice(0, 16), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    return PSEUDONYM_PREFIX + hex;
  } catch {
    return undefined;
  }
}

/** O mínimo do cliente PostHog que a identidade usa (facilita o teste). */
export interface IdentityClient {
  identify(id: string): void;
  reset(): void;
  get_distinct_id(): string;
}

export type IdentityStep = "none" | "identify" | "reset" | "reset+identify";

/**
 * Passo a dar quando a conta muda. `current` é o ID com que o PostHog está identificado agora
 * (`undefined` se anônimo); `next` é o pseudônimo da conta atual (`undefined` sem conta).
 */
export function identityStep(
  current: string | undefined,
  next: string | undefined,
): IdentityStep {
  if (current === next) return "none";
  if (!current) return "identify"; // anônimo → entrou: une o histórico anônimo deste aparelho
  if (!next) return "reset"; // saiu da conta
  return "reset+identify"; // trocou de conta: nada da anterior passa para a nova
}

/** ID identificado atual (nosso pseudônimo) ou `undefined` se o cliente está anônimo. */
export function identifiedId(client: IdentityClient): string | undefined {
  const id = client.get_distinct_id();
  return id?.startsWith(PSEUDONYM_PREFIX) ? id : undefined;
}

export function applyIdentity(
  client: IdentityClient,
  next: string | undefined,
) {
  const step = identityStep(identifiedId(client), next);
  if (step === "reset" || step === "reset+identify") client.reset();
  if ((step === "identify" || step === "reset+identify") && next)
    client.identify(next);
  return step;
}
