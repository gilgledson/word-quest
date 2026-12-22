/** Tela da partida do Construtor: montar a jogada, prévia verde/vermelha, confirmar e o estado salvo. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MatchView } from "../../features/builder/BuilderPage";
import { tutorialGame } from "../../features/builder/tutorial";
import { saveGame } from "../../features/builder/localGames";
import { initialPlayer } from "../../services/repository";
import { usePlayer } from "../../stores/player";
import { dawgDict } from "./helpers";

const dict = dawgDict();
const KEY = "tutorial";

function setup() {
  const game = tutorialGame("pt", dict.version);
  usePlayer.setState({
    player: saveGame(
      { ...initialPlayer, name: "Ana", sound: false },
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
const rackBtn = (l: string) =>
  screen
    .getAllByRole("button", { name: l })
    .find((b) => b.closest(".wb-rack"))!;
const cell = (r: number, c: number) =>
  screen.getByRole("button", {
    name: new RegExp(`^Linha ${r + 1}, coluna ${c + 1}:`),
  });
const place = (l: string, r: number, c: number) => {
  fireEvent.click(rackBtn(l));
  fireEvent.click(cell(r, c));
};

describe("tela da partida", () => {
  beforeEach(setup);
  afterEach(cleanup);

  it("começa com uma letra no centro, 7 na mão e o saco com 9 de 24", () => {
    expect(cell(3, 3).textContent).toContain("A");
    expect(document.querySelectorAll(".wb-rack button")).toHaveLength(7);
    expect(
      screen.getByRole("status", { name: /Saco de letras: 9 de 24/ }),
    ).toBeTruthy();
  });

  it("prévia ao vivo: válida em verde com os pontos; inválida em vermelho e Confirmar desligado", () => {
    place("C", 3, 2);
    place("S", 3, 4);
    place("A", 3, 5);
    expect(document.querySelector(".wb-preview.ok")?.textContent).toContain(
      "CASA",
    );
    expect(document.querySelector(".wb-preview.ok")?.textContent).toContain(
      "+6",
    );
    const confirm = screen.getByRole("button", {
      name: "Confirmar",
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    // tira o A (toque na casa devolve à mão) e põe embaixo do S: "SA" vertical? forma CAS + SA
    fireEvent.click(cell(3, 5));
    place("R", 4, 4);
    expect(document.querySelector(".letter.pending.wb-bad")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Confirmar" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("pode deixar uma letra solta no meio da montagem (sem erro antes da hora)", () => {
    place("C", 0, 0);
    expect(cell(0, 0).textContent).toContain("C");
    expect(document.querySelector(".wb-preview.bad")?.textContent).toMatch(
      /Ligue a palavra/,
    );
  });

  it("confirmar salva o estado oficial, repõe a mão e passa a vez", async () => {
    place("C", 3, 2);
    place("S", 3, 4);
    place("A", 3, 5);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    });
    const g = usePlayer.getState().player.builderGames![KEY];
    expect(g.state.rev).toBe(1);
    expect(g.state.scores[0]).toBe(6);
    expect(g.state.racks[0]).toHaveLength(7);
    expect(g.state.bag).toHaveLength(6);
    expect(g.state.turn).toBe(1);
    expect(g.tutorialStep).toBe(2);
    // como nas Palavras Cruzadas: as peças do jogador em azul; a letra do centro sem dono
    expect(g.state.board.tiles["3,2"].by).toBe(0);
    expect(g.state.board.tiles["3,3"].by).toBeUndefined();
    expect(cell(3, 2).classList.contains("owner-p")).toBe(true);
    expect(cell(3, 2).getAttribute("aria-label")).toContain("C, sua");
    expect(cell(3, 3).classList.contains("owner-p")).toBe(false);
  });

  it("tocar na letra posta devolve à mão sem gastar a vez; sem peça posta o botão do meio é Passar", () => {
    expect(screen.queryByRole("button", { name: "Embaralhar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
    place("C", 3, 2);
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeTruthy();
    fireEvent.click(cell(3, 2));
    expect(document.querySelectorAll(".wb-rack button")).toHaveLength(7);
    expect(usePlayer.getState().player.builderGames![KEY].state.rev).toBe(0);
    expect(screen.getByRole("button", { name: "Passar" })).toBeTruthy();
  });

  it("no tutorial dá para passar a vez, sem pergunta: o roteiro para e a partida segue", async () => {
    const native = vi.spyOn(window, "confirm");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Passar" }));
    });
    const g = usePlayer.getState().player.builderGames![KEY];
    expect(g.state.turn).toBe(1);
    expect(g.tutorialStep).toBe(4);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(native).not.toHaveBeenCalled();
    native.mockRestore();
  });
});

describe("fase final", () => {
  afterEach(cleanup);
  it("saco vazio com peças nas mãos: aviso FASE FINAL uma vez e a partida continua", () => {
    const game = tutorialGame("pt", dict.version);
    const st = game.state;
    // passa as 9 peças do saco para as mãos (sem criar nem perder: só mudam de lugar)
    st.racks[1] = [...st.racks[1], ...st.bag.splice(0)];
    st.finalPhase = true;
    usePlayer.setState({
      player: saveGame({ ...initialPlayer, name: "Ana", sound: false }, "fim", {
        ...game,
        kind: "casual",
      }),
    });
    const Wrapper = () => {
      const g = usePlayer((s) => s.player.builderGames?.fim);
      return g ? (
        <MatchView
          gameKey="fim"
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
    expect(screen.getByText("FASE FINAL!")).toBeTruthy();
    expect(
      screen.getByText("Fase final — use suas últimas letras"),
    ).toBeTruthy();
    expect(usePlayer.getState().player.builderGames!.fim.finalAnnounced).toBe(
      true,
    );
    expect(usePlayer.getState().player.builderGames!.fim.state.status).toBe(
      "playing",
    );
    expect(screen.queryByText(/acabou/i)).toBeNull();
  });
});

describe("fim antecipado na tela", () => {
  afterEach(cleanup);
  it("reabrir uma partida já bloqueada encerra e mostra o motivo", () => {
    const game = tutorialGame("pt", dict.version);
    const st = game.state;
    // tabuleiro todo de Q, menos o centro: nenhuma letra forma "Q?Q" (bloqueio comprovado)
    st.bag.splice(0);
    st.board.tiles = {};
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 7; c++)
        if (!(r === 3 && c === 3))
          st.board.tiles[`${r},${c}`] = {
            id: `q${r}${c}`,
            letter: "Q",
            points: 10,
          };
    st.config = { ...st.config, totalTiles: 48 + st.racks.flat().length };
    usePlayer.setState({
      player: saveGame(
        { ...initialPlayer, name: "Ana", sound: false },
        "bloq",
        { ...game, kind: "casual" },
      ),
    });
    const Wrapper = () => {
      const g = usePlayer((s) => s.player.builderGames?.bloq);
      return g ? (
        <MatchView
          gameKey="bloq"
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
    expect(usePlayer.getState().player.builderGames!.bloq.state.endReason).toBe(
      "board_blocked",
    );
    expect(
      screen.getByText("Não há mais espaço para novas palavras!"),
    ).toBeTruthy();
  });
});
