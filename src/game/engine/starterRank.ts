/**
 * Prioridade da palavra que o jogador novo deve resolver (tutorial e duelos fáceis do começo da
 * Aventura). Regra pura, sem React nem armazenamento: o motor (`RackManager.keepCompletable`) e a
 * tela (`tutorialPick`) usam a mesma ordem.
 *
 * As charadas de 2 letras ("Plural de o" = OS, "Antes do dois" = UM) eram onde o jogador novo
 * travava e desistia (Clarity, 8/12/2026). Por isso 3–4 letras vêm primeiro, como preferência:
 *   1. 3 a 4 letras;
 *   2. 5 letras com até 3 casas vazias (já meio montada);
 *   3. qualquer outra;
 *   4. 2 letras (ou menos), só sem alternativa.
 * No mesmo nível, fechar com uma letra só ensina pouco (vai depois), e então menos casas vazias.
 * Menor é melhor; compare com `rankBefore`.
 */
export function starterRank(length: number, empty: number): number[] {
  const tier =
    length <= 2 ? 4 : length <= 4 ? 1 : length === 5 && empty <= 3 ? 2 : 3;
  return [tier, empty < 2 ? 1 : 0, empty];
}

/** `a` vem estritamente antes de `b` (critério a critério; empate não troca). */
export function rankBefore(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** Nível 4 (2 letras) é o último recurso. */
export const lastResort = (rank: number[]) => rank[0] >= 4;
