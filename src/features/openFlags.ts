/**
 * Marcas que valem só para esta abertura do app (somem ao recarregar). Uma tela de presente por
 * abertura (25/12/2026): no teste da PlaytestCloud o jogador voltou ao jogo e passou pela
 * recompensa diária e, em seguida, pelo presente de Natal antes de poder jogar.
 */
let dailyClaimedNow = false;
export const markDailyClaimed = () => {
  dailyClaimedNow = true;
};
export const dailyClaimedThisOpen = () => dailyClaimedNow;
/** Só para os testes: simula uma nova abertura do app. */
export const resetOpenFlags = () => {
  dailyClaimedNow = false;
};
