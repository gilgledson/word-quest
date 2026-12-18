/** Tutorial do Construtor no formato das Palavras Cruzadas: balão, letra a letra, depois o ✓. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MatchView } from "../../features/builder/BuilderPage";
import { tutorialGame, tutorialGuide } from "../../features/builder/tutorial";
import { saveGame } from "../../features/builder/localGames";
import { initialPlayer } from "../../services/repository";
import { usePlayer } from "../../stores/player";
import { dawgDict } from "./helpers";

const dict = dawgDict();
const KEY = "tutorial";

function setup() {
  usePlayer.setState({
    player: saveGame(
      { ...initialPlayer, name: "Ana", sound: false },
      KEY,
      tutorialGame("pt", dict.version),
    ),
  });
  const Wrapper = () => {
    const g = usePlayer((s) => s.player.builderGames?.[KEY]);
    return g ? (
      <MatchView
        gameKey={KEY}
        game={g}
        dict={dict}
        lang="pt"
        fx={false}
        sound={false}
      />
    ) : null;
  };
  render(
    <MemoryRouter>
      <Wrapper />
    </MemoryRouter>,
  );
}
const bubble = () => document.querySelector(".coach-bubble")?.textContent ?? "";
const rackBtn = (l: string) =>
  screen
    .getAllByRole("button", { name: l })
    .find((b) => b.closest(".wb-rack"))!;
const cell = (key: string) => document.querySelector(`[data-cell="${key}"]`)!;

describe("tutorial guiado do Construtor", () => {
  beforeEach(setup);
  afterEach(cleanup);

  it("roteiro: casas novas de CASA e de RATO, apoiadas no A do centro e no R do rival", () => {
    const first = tutorialGuide("pt", 1)!;
    expect(first.word).toBe("CASA");
    expect(first.cells.map((c) => c.letter).join("")).toBe("CSA");
    expect(first.anchor).toBe("3,3");
    const second = tutorialGuide("pt", 3)!;
    expect(second.word).toBe("RATO");
    expect(second.anchor).toBe("6,3");
    expect(tutorialGuide("pt", 2)).toBeNull();
    expect(tutorialGuide("pt", 4)).toBeNull();
  });

  it("primeiro a letra do centro, depois letra a letra e, completa, o ✓ com os pontos", async () => {
    expect(bubble()).toContain("Este é o A do centro");
    expect(bubble()).toContain("CASA");
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(bubble()).toContain("Monte sua primeira palavra!");
    expect(bubble()).toContain("0 de 3 letras");
    expect(bubble()).toContain("Próxima letra: C");
    // as letras do banco levam a marca do tutorial (a mão procura a peça pela marca)
    expect(rackBtn("C").getAttribute("data-tile")).toBeTruthy();
    for (const [l, key] of [
      ["C", "3,2"],
      ["S", "3,4"],
      ["A", "3,5"],
    ]) {
      fireEvent.click(rackBtn(l));
      fireEvent.click(cell(key));
    }
    expect(bubble()).toContain("Palavra completa!");
    expect(bubble()).toContain("+6 pontos");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    });
    // vez do rival: sem balão, a faixa 2/4
    expect(document.querySelector(".coach-bubble")).toBeNull();
    expect(document.querySelector(".wb-tip")?.textContent).toContain("2/4");
  });
});
