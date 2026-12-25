import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssistantToggle } from "../features/puzzle/AssistantToggle";

afterEach(cleanup);

describe("Assistente de jogo (pílula do cartão da pista)", () => {
  it("mostra o nome, o estado e troca ao tocar", () => {
    const onChange = vi.fn();
    const { rerender } = render(<AssistantToggle on onChange={onChange} />);
    const sw = screen.getByRole("switch", { name: /Assistente de jogo/ });
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(sw).toHaveTextContent("Assistente de jogo");
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(false);
    rerender(<AssistantToggle on={false} onChange={onChange} />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenLastCalledWith(true);
  });
});

const sent = vi.hoisted(() => ({
  events: [] as { name: string; params?: object }[],
  props: [] as [string, string][],
}));
vi.mock("../services/telemetry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/telemetry")>()),
  track: (name: string, params?: object) => sent.events.push({ name, params }),
  setUserProperty: (k: string, v: string) => sent.props.push([k, v]),
}));

describe("medição do Assistente de jogo", () => {
  it("evento assistant_toggle com assistant on/off e a propriedade de usuário", async () => {
    const { reportAssistant } =
      await import("../features/puzzle/AssistantToggle");
    reportAssistant(false, "partida", { mode: "campaign" });
    expect(sent.events.at(-1)).toEqual({
      name: "assistant_toggle",
      params: { assistant: "off", from: "partida", mode: "campaign" },
    });
    expect(sent.props.at(-1)).toEqual(["assistant", "off"]);
    reportAssistant(true, "ajustes");
    expect(sent.props.at(-1)).toEqual(["assistant", "on"]);
  });
});
