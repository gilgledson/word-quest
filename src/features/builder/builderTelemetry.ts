/**
 * Medição do Construtor de Palavras. `builder_player` = "sim" (propriedade do usuário no GA4) marca
 * quem já começou uma partida do modo: dá para comparar retenção e partidas de quem joga o
 * Construtor com quem não joga.
 */
import { setUserProperty, track } from "../../services/telemetry";

export function builderStarted(params: {
  kind: string;
  size: number;
  tiles: number;
}) {
  setUserProperty("builder_player", "sim");
  track("builder_start", params);
}
