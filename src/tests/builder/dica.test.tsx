/** Dica do Construtor e aviso de "nenhuma palavra possível". */
import { afterEach, describe, expect, it } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MatchView } from "../../features/builder/BuilderPage";
import { tutorialGame } from "../../features/builder/tutorial";
import { saveGame } from "../../features/builder/localGames";
import { suggestMove } from "../../game/builder/hint";
import { generateMoves } from "../../game/builder/movegen";
import { analyzeMove } from "../../game/builder/words";
import { makeConfig } from "../../game/builder/config";
import type { LocalBuilderGame } from "../../game/builder/progress";
import { initialPlayer } from "../../services/repository";
import { usePlayer } from "../../stores/player";
import { boardFrom, dawgDict, tile } from "./helpers";

const dict = dawgDict();
const rules = makeConfig("normal", { lang: "pt" });

describe("suggestMove (motor)", () => {
  it("sugere a jogada de mais pontos, válida pela mesma regra do jogador", () => {
    const board = boardFrom(["...", ".A.", "..."], 7);
    const rack = [..."CSAMOLR"].map(tile);
    const hint = suggestMove(board, rack, dict, dict, rules);
    expect(hint.kind).toBe("move");
    if (hint.kind !== "move") return;
    const check = analyzeMove(board, rack, hint.placements, dict, rules);
    expect(check.error).toBeNull();
    expect(check.score).toBe(hint.score);
    const all = generateMoves(board, rack, dict, rules);
    expect(hint.score).toBe(Math.max(...all.map((m) => m.analysis.score)));
  });

  it("prefere palavras comuns: com o vocabulário comum só tendo CASA, sugere CASA", () => {
    const board = boardFrom(["...", ".A.", "..."], 7);
    const rack = [..."CSAMOLR"].map(tile);
    const common = dawgDict(["CASA"], "comum");
    const hint = suggestMove(board, rack, common, dict, rules);
    expect(hint.kind === "move" && hint.words).toEqual(["CASA"]);
  });

  it("sem palavra possível com a mão: 'none'", () => {
    const board = boardFrom(["...", ".A.", "..."], 7);
    const rack = [..."BCFGHJV"].map(tile);
    expect(suggestMove(board, rack, dict, dict, rules).kind).toBe("none");
  });
});

const KEY = "casual:dica";

function setup(rackLetters?: string, coins = 100) {
  const base = tutorialGame("pt", dict.version);
  const game: LocalBuilderGame = { ...base, kind: "casual" };
  if (rackLetters)
    game.state = {
      ...game.state,
      racks: [[...rackLetters].map(tile), game.state.racks[1]],
    };
  usePlayer.setState({
    player: saveGame(
      { ...initialPlayer, name: "Ana", sound: false, coins },
      KEY,
      game,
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

describe("dica na tela", () => {
  afterEach(cleanup);

  it("põe a jogada no tabuleiro, cobra 20 moedas e a próxima custa 40", async () => {
    setup();
    const button = screen.getByRole("button", { name: "Dica: 20 moedas" });
    await act(async () => fireEvent.click(button));
    await waitFor(() =>
      expect(document.querySelector(".wb-hint-text")?.textContent).toMatch(
        /Que tal .+\? \+\d+ pontos/,
      ),
    );
    const p = usePlayer.getState().player;
    expect(p.coins).toBe(80);
    expect(p.builderGames?.[KEY]?.hints).toBe(1);
    expect(
      screen
        .getByRole("button", { name: "Confirmar" })
        .hasAttribute("disabled"),
    ).toBe(false);
    expect(
      screen.getByRole("button", { name: "Dica: 40 moedas" }),
    ).toBeTruthy();
  });

  it("sem moedas: avisa e não mexe em nada", async () => {
    setup(undefined, 5);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Dica: 20 moedas" })),
    );
    expect(screen.getByText("A dica custa 20 moedas.")).toBeTruthy();
    expect(usePlayer.getState().player.coins).toBe(5);
  });

  it("mão sem palavra possível: avisa, destaca Trocar e a dica não cobra", async () => {
    setup("BCFGHJV");
    await waitFor(() =>
      expect(document.querySelector(".wb-no-moves")?.textContent).toContain(
        "Troque letras ou passe a vez",
      ),
    );
    expect(
      screen
        .getByRole("button", { name: "Trocar" })
        .classList.contains("wb-nudge"),
    ).toBe(true);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Dica: 20 moedas" })),
    );
    expect(usePlayer.getState().player.coins).toBe(100);
  });
});
