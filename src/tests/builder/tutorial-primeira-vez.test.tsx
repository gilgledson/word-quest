/** Primeira vez no Construtor: o tutorial abre antes; pular ou terminar leva aonde o jogador ia. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import {
  afterTutorial,
  useTutorialGate,
} from "../../features/builder/tutorialGate";
import { MatchView } from "../../features/builder/BuilderPage";
import { tutorialGame } from "../../features/builder/tutorial";
import { saveGame } from "../../features/builder/localGames";
import { initialPlayer } from "../../services/repository";
import { usePlayer } from "../../stores/player";
import { dawgDict } from "./helpers";

vi.mock("../../services/telemetry", async (orig) => ({
  ...(await orig<object>()),
  track: () => {},
}));

const dict = dawgDict();
function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
function Gated() {
  const gate = useTutorialGate();
  return gate ?? <p>partida</p>;
}

describe("tutorial na primeira vez", () => {
  beforeEach(() =>
    usePlayer.setState({
      player: { ...initialPlayer, name: "Ana", sound: false },
    }),
  );
  afterEach(cleanup);

  it("quem nunca fez o tutorial é levado a ele, guardando o destino", () => {
    render(
      <MemoryRouter initialEntries={["/construtor/adv%3Ac%3Avila%3A1"]}>
        <Routes>
          <Route path="/construtor/tutorial" element={<Where />} />
          <Route path="*" element={<Gated />} />
        </Routes>
      </MemoryRouter>,
    );
    const where = screen.getByTestId("where").textContent!;
    expect(where.startsWith("/construtor/tutorial?depois=")).toBe(true);
    expect(afterTutorial(where.slice(where.indexOf("?")))).toBe(
      "/construtor/adv%3Ac%3Avila%3A1",
    );
  });

  it("quem já fez segue direto", () => {
    usePlayer.setState({
      player: { ...initialPlayer, name: "Ana", builderTutorialDone: true },
    });
    render(
      <MemoryRouter initialEntries={["/construtor"]}>
        <Gated />
      </MemoryRouter>,
    );
    expect(screen.getByText("partida")).toBeTruthy();
  });

  it("o destino só aceita caminhos do próprio app", () => {
    expect(afterTutorial("?depois=https%3A%2F%2Fexemplo.com")).toBe("/");
    expect(afterTutorial("?depois=%2F%2Fexemplo.com")).toBe("/");
    expect(afterTutorial("")).toBe("/");
  });

  it("Pular (no balão do tutorial) marca como feito e leva ao destino", () => {
    const game = tutorialGame("pt", dict.version);
    usePlayer.setState({
      player: saveGame(
        { ...initialPlayer, name: "Ana", sound: false },
        "tutorial",
        game,
      ),
    });
    const Tut = () => {
      const g = usePlayer((s) => s.player.builderGames?.tutorial);
      return g ? (
        <MatchView
          gameKey="tutorial"
          game={g}
          dict={dict}
          lang="pt"
          fx={false}
          sound={false}
        />
      ) : null;
    };
    render(
      <MemoryRouter
        initialEntries={["/construtor/tutorial?depois=%2Fconstrutor"]}
      >
        <Routes>
          <Route path="/construtor/tutorial" element={<Tut />} />
          <Route path="/construtor" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    // o "Pular" fica no balão do tutorial guiado (o mesmo das Palavras Cruzadas)
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    expect(usePlayer.getState().player.builderTutorialDone).toBe(true);
    expect(usePlayer.getState().player.builderGames?.tutorial).toBeUndefined();
    expect(screen.getByTestId("where").textContent).toBe("/construtor");
  });
});
