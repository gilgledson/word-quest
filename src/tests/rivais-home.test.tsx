import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RivalsStrip } from "../features/Rivals";
import { useInbox } from "../features/inbox";
import { withRival, withRivalResult } from "../game/rivals";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

const befriend = vi.fn().mockResolvedValue("sent");
vi.mock("../features/friendActions", async (importOriginal) => {
  const mod =
    await importOriginal<typeof import("../features/friendActions")>();
  return { ...mod, befriend: (...a: unknown[]) => befriend(...a) };
});
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});

const seed = (names: string[]) => {
  let book = undefined as ReturnType<typeof withRival> | undefined;
  names.forEach((name, i) => {
    book = withRival(
      book,
      { uid: `u${i}`, name, avatar: "panda" },
      Date.now() - i * 3_600_000,
    );
  });
  book = withRivalResult(book, "u0", "SALA01", "win");
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), rivals: book },
    ready: true,
  });
};
const open = () =>
  render(
    <MemoryRouter>
      <RivalsStrip />
    </MemoryRouter>,
  );

describe("Rivais recentes na tela inicial", () => {
  beforeEach(() => {
    befriend.mockClear();
    useInbox.setState({ friends: [], requests: [] });
  });
  afterEach(cleanup);

  it("sem nenhum duelo contra pessoa, a faixa não aparece", () => {
    seed([]);
    open();
    expect(
      screen.queryByRole("button", { name: /Rivais recentes/ }),
    ).toBeNull();
  });

  it("a faixa abre a lista com placar, Desafiar, amizade e busca pelo nome", () => {
    seed(["Deilton", "Fernanda", "Ágata", "Bia"]);
    useInbox.setState({
      friends: [{ uid: "u1", name: "Fernanda", avatar: "panda", at: 1 }],
    } as never);
    open();
    fireEvent.click(
      screen.getByRole("button", { name: "Rivais recentes: 4 jogadores" }),
    );
    const sheet = screen.getByRole("dialog", { name: "Rivais recentes" });
    const rows = within(sheet).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent("Deilton");
    expect(
      within(rows[0]).getByLabelText("Você venceu 1, perdeu 0"),
    ).toBeInTheDocument();
    expect(
      within(rows[0]).getByRole("link", { name: "Desafiar Deilton" }),
    ).toHaveAttribute("href", "/online/nova?desafio=u0&nome=Deilton");
    // Fernanda já é amiga: selo no lugar do botão.
    expect(within(rows[1]).getByText("Amigo")).toBeInTheDocument();
    fireEvent.click(
      within(rows[0]).getByRole("button", {
        name: "Adicionar Deilton aos amigos",
      }),
    );
    expect(befriend).toHaveBeenCalledWith("u0", "rivais");
    // Busca sem acento e sem caixa.
    fireEvent.change(
      within(sheet).getByRole("searchbox", { name: "Buscar pelo nome" }),
      {
        target: { value: "agata" },
      },
    );
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(1);
    expect(within(sheet).getByText("Ágata")).toBeInTheDocument();
    fireEvent.change(within(sheet).getByRole("searchbox"), {
      target: { value: "zzz" },
    });
    expect(
      within(sheet).getByText(
        "Ninguém com esse nome entre seus rivais recentes.",
      ),
    ).toBeInTheDocument();
  });
});
