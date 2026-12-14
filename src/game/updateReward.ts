/**
 * Prêmio por atualizar o app da loja: quem está numa versão nativa anterior à 7.3 (sem o Appodeal
 * e sem a atualização pela Play) vê na tela inicial o convite para atualizar. A versão antiga fica
 * anotada no jogador; ao abrir já numa versão nova, ele ganha as moedas, uma vez só.
 *
 * Quem atualizou antes desta regra não tem a versão antiga anotada e não ganha (não há como saber).
 */
export const UPDATE_REWARD = {
  coins: 100,
  /** Primeira versão da loja que não precisa mais do convite. */
  minNative: "7.3",
} as const;

export interface WithUpdateReward {
  coins: number;
  /** Última versão antiga da loja (anterior à `minNative`) em que o jogador foi visto. */
  oldNative?: string;
  /** Já ganhou as moedas por atualizar. */
  updateRewarded?: boolean;
}

/** `a` é anterior a `b` ("6.10" vem depois de "6.9"). */
export function versionLess(a: string, b: string) {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0;
  }
  return false;
}

/** Versão da loja antiga, que deve ser atualizada. */
export const isOldNative = (native: string | undefined) =>
  !!native && versionLess(native, UPDATE_REWARD.minNative);

/** Anota a versão antiga em que o jogador está (devolve o mesmo objeto se nada muda). */
export function noteNative<P extends WithUpdateReward>(
  p: P,
  native: string,
): P {
  if (!isOldNative(native) || p.oldNative === native) return p;
  return { ...p, oldNative: native };
}

/** Está numa versão nova, veio de uma antiga e ainda não ganhou. */
export const updateRewardDue = (
  p: WithUpdateReward,
  native: string | undefined,
) => !!native && !isOldNative(native) && !!p.oldNative && !p.updateRewarded;

export function claimUpdateReward<P extends WithUpdateReward>(p: P): P {
  if (p.updateRewarded) return p;
  return { ...p, coins: p.coins + UPDATE_REWARD.coins, updateRewarded: true };
}
