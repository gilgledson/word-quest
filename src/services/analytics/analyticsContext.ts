/**
 * Contexto comum dos eventos do PostHog: categoria de layout (layout.ts), modo de jogo e mundo.
 */
import { adventureWorld } from "../../data/catalog";

export { layoutCategory, viewportContext, type LayoutCategory } from "./layout";

/** Modo de jogo a partir do nome da tela (`screenOf`), ou `undefined` fora de uma partida. */
export function gameModeOf(screen: string): string | undefined {
  switch (screen) {
    case "partida_aventura":
      return "adventure";
    case "partida_casual":
      return "casual";
    case "partida_diario":
      return "daily";
    case "partida_torre":
      return "tower";
    case "partida_online":
      return "online";
    case "construtor_tutorial":
    case "partida_construtor":
    case "partida_construtor_aventura":
    case "partida_construtor_bot":
    case "partida_construtor_online":
      return "builder";
    default:
      return undefined;
  }
}

/** Mundo da Aventura quando o evento traz a fase (`level_id`). */
export function worldOf(props: Record<string, unknown>): string | undefined {
  const id = props.level_id;
  return typeof id === "string" ? adventureWorld(id) : undefined;
}
