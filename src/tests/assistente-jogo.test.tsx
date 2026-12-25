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
