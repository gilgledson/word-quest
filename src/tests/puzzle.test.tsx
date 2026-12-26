import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
  within,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, it, expect, vi } from "vitest";
import { Layout } from "../components/Layout";
import { PuzzlePage } from "../features/PuzzlePage";
import { levels } from "../data/catalog";
import {
  PuzzleEngine,
  duelStars,
  economy,
  positions,
} from "../game/crossword-engine";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";
import { DEV_FLAG_KEY } from "../services/adsConfig";
import { setAdDriver, startRewarded } from "../services/rewardedAds";
import { withMilestone } from "../game/funnel";
const tracked: { name: string; params: Record<string, unknown> }[] = [];
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params: Record<string, unknown> = {}) => {
      tracked.push({ name, params });
      mod.track(name, params as never);
    },
  };
});
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const level = levels[0];
const solution: Record<string, string> = {};
for (const w of level.words)
  for (const c of positions(w)) solution[c.key] = c.letter;
const firstWord = level.words[0];
const [firstRow, firstCol] = positions(firstWord)[0].key.split(",").map(Number);

function mount(path = "/play/vila-1?vs=medio", withLayout = false) {
  const page = <Route path="/play/:id" element={<PuzzlePage />} />;
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        {withLayout ? <Route element={<Layout />}>{page}</Route> : page}
      </Routes>
    </MemoryRouter>,
  );
}
// Mecânicas da partida, fora do tutorial (que tem testes próprios e escolhe a palavra pelo banco).
function open(coins = initialPlayer.coins, path?: string) {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), coins, tutorialDone: true },
    ready: true,
  });
  mount(path);
}
/** Jogador que já venceu fases da Aventura: a troca de letras volta a ser paga. */
function openVeteran(coins = initialPlayer.coins) {
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      coins,
      tutorialDone: true,
      stars: { "vila-2": 1, "vila-3": 1, "vila-4": 1 },
    },
    ready: true,
  });
  mount();
}
const player = () => usePlayer.getState().player;
const session = (key = "vs:vila-1:medio") => player().sessions[key];
const rackButtons = () =>
  screen.queryAllByRole("button", { name: /^Inserir letra/ });
const rackLetters = () =>
  rackButtons().map((b) => b.getAttribute("aria-label")!.slice(-1));
const cell = (row: number, col: number, content: string) =>
  screen.getByRole("button", {
    name: `Linha ${row + 1}, coluna ${col + 1}: ${content}`,
  });
/** Etiquetas do resumo da jogada no painel da pista: [cor, texto]. */
const chips = () =>
  [...document.querySelectorAll(".msg-summary .msg-chip")].map((el) => [
    el.classList.contains("good")
      ? "good"
      : el.classList.contains("bad")
        ? "bad"
        : "info",
    el.textContent,
  ]);
const confirmButton = () =>
  screen.getByRole("button", {
    name: /^(Confirmar \d+ letras?|Passar a vez)$/,
  });
function dragTo(letter: string, target: Element | null, pointerType = "mouse") {
  const [tile] = screen.getAllByRole("button", {
    name: `Inserir letra ${letter}`,
  });
  vi.spyOn(document, "elementFromPoint").mockReturnValue(target);
  fireEvent.pointerDown(tile, {
    pointerId: 1,
    pointerType,
    button: 0,
    clientX: 50,
    clientY: 500,
  });
  fireEvent.pointerMove(tile, {
    pointerId: 1,
    pointerType,
    clientX: 100,
    clientY: 250,
  });
  fireEvent.pointerUp(tile, {
    pointerId: 1,
    pointerType,
    clientX: 100,
    clientY: 250,
  });
  return tile;
}
/** Coloca no tabuleiro todas as peças do banco que têm casa certa livre; devolve quantas. */
function placeCorrectTiles() {
  let placed = 0;
  for (let i = 0; i < 8; i++) {
    const letters = rackLetters();
    let target: [string, string] | undefined;
    let el: Element | null = null;
    for (const [k, l] of Object.entries(solution)) {
      if (!letters.includes(l)) continue;
      const [r, c] = k.split(",").map(Number);
      el = document.querySelector(
        `[aria-label="Linha ${r + 1}, coluna ${c + 1}: vazia"]`,
      );
      if (el) {
        target = [k, l];
        break;
      }
    }
    if (!target || !el) break;
    fireEvent.click(el);
    dragTo(target[1], el);
    placed++;
  }
  return placed;
}

it("mostra a grade inteira da fase (6×6 na Vila), densa, sem rolagem e sem barra de navegação", () => {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), tutorialDone: true },
    ready: true,
  });
  render(
    <MemoryRouter initialEntries={["/play/vila-1"]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="play/:id" element={<PuzzlePage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  const board = document.querySelector<HTMLElement>(".board")!;
  expect(level.rows * level.cols).toBe(36);
  expect(board.querySelectorAll(".cell")).toHaveLength(level.rows * level.cols);
  expect(board.style.gridTemplateColumns).toContain(`repeat(${level.cols}`);
  expect(board.style.gridTemplateRows).toContain(`repeat(${level.rows}`);
  expect(board.querySelectorAll(".cell.blocked").length).toBeLessThanOrEqual(5);
  expect(board.querySelectorAll(".cell.clue.double").length).toBeGreaterThan(0);
  expect(document.querySelector(".board-scroll")).toBeNull();
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(rackButtons()).toHaveLength(5);
});
it("cada metade de uma pista dupla seleciona a sua própria palavra", () => {
  open();
  const double = document.querySelector(".cell.clue.double")!;
  const halves = [...double.querySelectorAll<HTMLElement>(".clue-half")];
  expect(halves).toHaveLength(2);
  // As setas ficam na borda da casa, uma por pista, apontando para a resposta.
  expect(halves[0].querySelector(".clue-arrow")).toHaveClass("to-right");
  expect(halves[1].querySelector(".clue-arrow")).toHaveClass("to-down");
  expect(halves[0]).not.toHaveTextContent("→");
  fireEvent.click(halves[1]);
  expect(halves[1]).toHaveClass("selected-clue");
  expect(halves[0]).not.toHaveClass("selected-clue");
  fireEvent.click(halves[0]);
  expect(halves[0]).toHaveClass("selected-clue");
});
it("as letras ficam pendentes até ✓, e ✓ devolve ao banco as erradas", () => {
  open();
  const [letter] = rackLetters();
  const wrongCell = positions(firstWord).find((c) => c.letter !== letter)!.key;
  const [r, c] = wrongCell.split(",").map(Number);
  const tile = dragTo(letter, cell(r, c, "vazia"));
  fireEvent.click(tile, { detail: 1 });
  expect(cell(r, c, letter)).toHaveClass("pending");
  expect(session().locked).toEqual([]);
  expect(rackButtons()).toHaveLength(4);
  fireEvent.click(confirmButton());
  expect(cell(r, c, "vazia")).toBeInTheDocument();
  expect(rackLetters()).toContain(letter);
  expect(session().scores.p).toBe(0);
  expect(screen.getByText(/Nenhuma letra certa/)).toBeInTheDocument();
  expect(screen.getByText(/1 letra voltou ao banco/)).toBeInTheDocument();
  expect(screen.queryByText(/voltaram/)).toBeNull();
  // Na tela, o resumo é uma etiqueta vermelha (sem desconto: o placar já estava em 0).
  expect(chips()).toEqual([["bad", "1 letra errada"]]);
});
it("letra errada confirmada custa 1 ponto, avisa na mensagem e não pinta nada de vermelho", () => {
  const key = "vs:vila-1:medio";
  const started = new PuzzleEngine(level).start(key, "medio");
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      sessions: { [key]: { ...started, scores: { p: 3, ai: 0 } } },
    },
    ready: true,
  });
  mount();
  const [letter] = rackLetters();
  const wrongCell = positions(firstWord).find((c) => c.letter !== letter)!.key;
  const [r, c] = wrongCell.split(",").map(Number);
  const tile = dragTo(letter, cell(r, c, "vazia"));
  fireEvent.click(tile, { detail: 1 });
  expect(document.querySelector(".incorrect, .word-error")).toBeNull();
  fireEvent.click(confirmButton());
  expect(document.querySelector(".incorrect, .word-error")).toBeNull();
  expect(session().scores.p).toBe(2);
  // No primeiro erro da vida do jogador, a mensagem conta a regra dos pontos.
  expect(
    screen.getByText(
      "Nenhuma letra certa · −1 ponto · 1 letra voltou ao banco · Cada letra errada tira 1 ponto",
    ),
  ).toBeInTheDocument();
  // Letras erradas e desconto juntos na etiqueta vermelha; o lembrete fica na linha de baixo.
  expect(chips()).toEqual([["bad", "1 letra errada · −1"]]);
  expect(document.querySelector(".msg-note")).toHaveTextContent(
    "Cada letra errada tira 1 ponto",
  );
  expect(usePlayer.getState().player.tipsSeen).toContain("erro");
});
it("depois do primeiro duelo, letra errada não repete o lembrete das letras úteis", () => {
  const key = "vs:vila-1:medio";
  const started = new PuzzleEngine(level).start(key, "medio");
  usePlayer.setState({
    player: withMilestone(
      {
        ...structuredClone(initialPlayer),
        tutorialDone: true,
        // Já leu a regra do primeiro erro.
        tipsSeen: ["erro"],
        sessions: { [key]: { ...started, scores: { p: 3, ai: 0 } } },
      },
      "first_duel_end",
    ),
    ready: true,
  });
  mount();
  const [letter] = rackLetters();
  const wrongCell = positions(firstWord).find((c) => c.letter !== letter)!.key;
  const [r, c] = wrongCell.split(",").map(Number);
  const tile = dragTo(letter, cell(r, c, "vazia"));
  fireEvent.click(tile, { detail: 1 });
  fireEvent.click(confirmButton());
  expect(
    screen.getByText(
      "Nenhuma letra certa · −1 ponto · 1 letra voltou ao banco",
    ),
  ).toBeInTheDocument();
  expect(chips()).toEqual([["bad", "1 letra errada · −1"]]);
  expect(document.querySelector(".msg-note")).toBeNull();
});
it("jogada mista: pontos na etiqueta verde, letra errada e desconto na vermelha", () => {
  open();
  // Uma peça na casa certa…
  const [key, right] = Object.entries(solution).find(([, l]) =>
    rackLetters().includes(l),
  )!;
  const [r, c] = key.split(",").map(Number);
  fireEvent.click(cell(r, c, "vazia"));
  dragTo(right, cell(r, c, "vazia"));
  // …e outra numa casa que pede outra letra.
  const [letter] = rackLetters();
  const wrongKey = Object.keys(solution).find(
    (k) => k !== key && solution[k] !== letter,
  )!;
  const [wr, wc] = wrongKey.split(",").map(Number);
  fireEvent.click(dragTo(letter, cell(wr, wc, "vazia")), { detail: 1 });
  fireEvent.click(confirmButton());
  const won = session().scores.p + 1;
  expect(chips()).toEqual([
    ["good", `+${won} ${won === 1 ? "ponto" : "pontos"}`],
    ["bad", "1 letra errada · −1"],
  ]);
  // O leitor de tela continua com a frase inteira; as etiquetas são só visuais.
  expect(document.querySelector(".msg-chips")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  expect(
    screen.getByText(new RegExp(`^\\+${won} pontos? · −1 ponto · 1 letra`)),
  ).toHaveClass("sr-only");
});
it("tempo esgotado: etiqueta do relógio na frente do resumo da jogada", () => {
  vi.useFakeTimers();
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      tutorialDone: true,
      turnTimer: true,
    },
    ready: true,
  });
  mount();
  expect(placeCorrectTiles()).toBeGreaterThan(0);
  act(() => {
    vi.advanceTimersByTime(25_500);
  });
  const won = session().scores.p;
  expect(chips()).toEqual([
    ["info", "Tempo esgotado"],
    ["good", `+${won} pontos`],
  ]);
});
it("outro aviso troca as etiquetas por texto (a jogada do rival, por exemplo)", () => {
  vi.useFakeTimers();
  open();
  expect(placeCorrectTiles()).toBeGreaterThan(0);
  fireEvent.click(confirmButton());
  expect(chips()).toHaveLength(1);
  act(() => {
    vi.advanceTimersByTime(8000);
  });
  expect(session().versus.turn).toBe("p");
  expect(chips()).toEqual([]);
});
it("letras certas travam no ✓ e rendem pontos", () => {
  open();
  const placed = placeCorrectTiles();
  expect(placed).toBeGreaterThan(0);
  expect(session().locked).toEqual([]);
  fireEvent.click(confirmButton());
  expect(session().locked).toHaveLength(placed);
  expect(session().scores.p).toBeGreaterThanOrEqual(placed);
  expect(document.querySelectorAll(".cell.owner-p").length).toBe(placed);
  const won = session().scores.p;
  expect(chips()).toEqual([["good", `+${won} pontos`]]);
});
it("tocar numa peça pendente a devolve ao banco, sem cobrar", () => {
  open();
  const before = rackLetters().sort();
  const [letter] = rackLetters();
  fireEvent.click(rackButtons()[0]);
  expect(rackButtons()).toHaveLength(4);
  fireEvent.click(cell(firstRow, firstCol, letter));
  expect(cell(firstRow, firstCol, "vazia")).toBeInTheDocument();
  expect(rackLetters().sort()).toEqual(before);
  expect(player().coins).toBe(100);
});
it("Dica custa 20 moedas e põe a letra certa, pendente; ao confirmar trava sem pontuar", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Dica" }));
  expect(player().coins).toBe(80);
  const hinted = session().hinted![0];
  const [r, c] = hinted.split(",").map(Number);
  expect(cell(r, c, solution[hinted])).toBeInTheDocument();
  expect(session().locked).toEqual([]);
  expect(session().scores.p).toBe(0);
  expect(session().versus.turn).toBe("p");
  fireEvent.click(screen.getByRole("button", { name: /^Confirmar/ }));
  expect(session().locked).toContain(hinted);
  expect(session().owners[hinted]).toBe("p");
  expect(session().scores.p).toBe(0);
});
it("Dica fica mais cara a cada uso (20, 40, 80) e segue a 80 enquanto houver moedas", () => {
  open(500);
  const hintBtn = () => screen.getByRole("button", { name: "Dica" });
  expect(hintBtn()).toHaveTextContent("20");
  fireEvent.click(hintBtn());
  expect(player().coins).toBe(480);
  expect(hintBtn()).toHaveTextContent("40");
  fireEvent.click(hintBtn());
  expect(player().coins).toBe(440);
  expect(hintBtn()).toHaveTextContent("80");
  fireEvent.click(hintBtn());
  expect(player().coins).toBe(360);
  expect(session().hints).toBe(3);
  // Sem limite por partida: a 4ª também custa 80.
  expect(hintBtn()).not.toBeDisabled();
  expect(hintBtn()).toHaveTextContent("80");
  fireEvent.click(hintBtn());
  expect(player().coins).toBe(280);
  expect(session().hints).toBe(4);
});
it("Trocar mostra o custo total, cobra 10 por peça e mantém o banco", () => {
  openVeteran();
  const [first] = rackLetters();
  fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
  const dialog = screen.getByRole("dialog", { name: "Trocar letras" });
  expect(dialog).toHaveTextContent("Custo: 0 moedas");
  fireEvent.click(
    screen.getAllByRole("button", { name: `Trocar letra ${first}` })[0],
  );
  expect(dialog).toHaveTextContent("Custo: 10 moedas");
  fireEvent.click(
    screen.getByRole("button", { name: /^Trocar por \d+ moedas$/ }),
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(player().coins).toBe(90);
  expect(rackButtons()).toHaveLength(5);
});
it("novato troca até as 5 letras de graça (uma vez por vez)", () => {
  open();
  expect(screen.getByRole("button", { name: "Trocar" })).toHaveTextContent(
    "grátis",
  );
  fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
  const dialog = screen.getByRole("dialog", { name: "Trocar letras" });
  expect(dialog).toHaveTextContent("trocar letras é grátis");
  expect(dialog).not.toHaveTextContent("Custo:");
  for (const t of screen.getAllByRole("button", { name: /^Trocar letra / }))
    fireEvent.click(t);
  expect(dialog).toHaveTextContent("5/5 selecionadas");
  fireEvent.click(screen.getByRole("button", { name: "Trocar grátis" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(player().coins).toBe(initialPlayer.coins);
  expect(rackButtons()).toHaveLength(5);
  expect(
    tracked.filter((e) => e.name === "letters_swap").at(-1)?.params,
  ).toMatchObject({
    count: 5,
    cost: "0",
    free: "sim",
  });
  expect(screen.getByRole("button", { name: "Trocar" })).toBeDisabled();
});
it("a troca vai até 3 peças e só uma vez por vez", () => {
  openVeteran();
  fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
  const dialog = screen.getByRole("dialog", { name: "Trocar letras" });
  expect(dialog).toHaveTextContent(
    "Até 3 peças: 1 por 10 · 2 por 20 · 3 por 35 moedas",
  );
  expect(dialog).toHaveTextContent("continua na sua vez");
  for (const t of screen.getAllByRole("button", { name: /^Trocar letra / }))
    fireEvent.click(t);
  expect(dialog).toHaveTextContent("3/3 selecionadas");
  expect(dialog).toHaveTextContent("Custo: 35 moedas");
  fireEvent.click(screen.getByRole("button", { name: "Trocar por 35 moedas" }));
  expect(player().coins).toBe(65);
  // Já trocou nesta vez: o botão fica desligado até confirmar a jogada.
  expect(screen.getByRole("button", { name: "Trocar" })).toBeDisabled();
});
it("cancelar a troca não cobra nada", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(player().coins).toBe(100);
});
it("o banco tem 5 peças e não há botões de + nem de Palavra", () => {
  open();
  expect(rackButtons()).toHaveLength(5);
  expect(screen.queryByRole("button", { name: "Adicionar letra" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Palavra" })).toBeNull();
  fireEvent.click(rackButtons()[0]);
  expect(rackButtons()).toHaveLength(4);
});
it("as peças só são repostas ao confirmar o turno", () => {
  open();
  const placed = placeCorrectTiles();
  expect(placed).toBeGreaterThan(0);
  expect(rackButtons().length).toBeLessThanOrEqual(5 - placed + 0);
  fireEvent.click(confirmButton());
  expect(rackButtons()).toHaveLength(5);
});
it("sem moedas para a dica: abre o aviso com quanto falta, não cobra e fecha no X", () => {
  open(5);
  fireEvent.click(screen.getByRole("button", { name: "Dica" }));
  const sheet = screen.getByRole("dialog", {
    name: "Faltam moedas para a dica",
  });
  expect(sheet).toHaveTextContent(/A dica custa \d+ moedas e você tem 5\./);
  expect(sheet).toHaveTextContent(
    "Você também ganha moedas vencendo partidas.",
  );
  expect(player().coins).toBe(5);
  expect(session()).toBeUndefined();
  expect(screen.queryByRole("link", { name: /loja/i })).toBeNull();
  expect(screen.queryByRole("button", { name: "Agora não" })).toBeNull();
  // Preço em texto e o evento próprio do aviso sem vídeo.
  expect(tracked.find((e) => e.name === "hint_no_coins")?.params.cost).toEqual(
    expect.any(String),
  );
  expect(
    tracked.find((e) => e.name === "hint_no_coins_novideo")?.params,
  ).toMatchObject({ reason: "sem_video" });
  tracked.length = 0;
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(
    screen.queryByRole("dialog", { name: "Faltam moedas para a dica" }),
  ).toBeNull();
  expect(
    tracked.find((e) => e.name === "hint_no_coins_close")?.params,
  ).toMatchObject({
    via: "fechar",
    coins: 5,
    has_video: "nao",
    reason: "sem_video",
  });
});
it("sem moedas e sem vídeo: 1 dica grátis por partida, sem cobrar moedas", async () => {
  open(5);
  fireEvent.click(screen.getByRole("button", { name: "Dica" }));
  const sheet = screen.getByRole("dialog", {
    name: "Faltam moedas para a dica",
  });
  expect(sheet).toHaveTextContent("Esta é por nossa conta (1 por partida)");
  expect(
    tracked.find((e) => e.name === "hint_no_coins_novideo")?.params,
  ).toMatchObject({ reason: "sem_video", free: "true" });
  tracked.length = 0;
  fireEvent.click(screen.getByRole("button", { name: "Usar 1 dica grátis" }));
  expect(tracked.map((e) => e.name)).toContain("hint_free_novideo");
  await waitFor(() => expect(session()?.hints).toBe(1));
  expect(player().coins).toBe(5);
  expect(player().videoHints ?? 0).toBe(0);
  // O limite de vídeos do dia não muda: não houve vídeo.
  expect(player().rewarded?.count ?? 0).toBe(0);
  expect(
    screen.queryByRole("dialog", { name: "Faltam moedas para a dica" }),
  ).toBeNull();
  // Já usou a desta partida: o aviso abre de novo sem a dica grátis.
  tracked.length = 0;
  fireEvent.click(screen.getByRole("button", { name: "Dica" }));
  await screen.findByRole("dialog", { name: "Faltam moedas para a dica" });
  expect(
    screen.queryByRole("button", { name: "Usar 1 dica grátis" }),
  ).toBeNull();
  expect(
    tracked.find((e) => e.name === "hint_no_coins_novideo")?.params,
  ).toMatchObject({ free: "false" });
});
it("sem moedas: o vídeo do aviso dá 5 dicas, a 1ª entra sozinha e as outras saem grátis", async () => {
  localStorage.setItem(DEV_FLAG_KEY, "1");
  setAdDriver({
    setup: async () => true,
    load: async () => true,
    show: async () => ({ earned: true as const }),
  });
  await startRewarded();
  open(5);
  fireEvent.click(screen.getByRole("button", { name: "Dica" }));
  tracked.length = 0;
  fireEvent.click(
    await screen.findByRole("button", { name: /Ver vídeo: ganhe 5 dicas/ }),
  );
  expect(tracked.map((e) => e.name)).toContain("hint_no_coins_video");
  await waitFor(() => expect(session()?.hints).toBe(1));
  expect(player().coins).toBe(5);
  expect(player().videoHints).toBe(4);
  expect(player().rewarded?.count).toBe(1);
  expect(
    screen.queryByRole("dialog", { name: "Faltam moedas para a dica" }),
  ).toBeNull();
  expect(screen.getByRole("button", { name: "Dica" })).toHaveTextContent(
    "grátis ×4",
  );
  setAdDriver(undefined);
  localStorage.removeItem(DEV_FLAG_KEY);
});
it("✓ sem peças pendentes vira Passar a vez", () => {
  open();
  expect(confirmButton()).toHaveAccessibleName("Passar a vez");
  fireEvent.click(rackButtons()[0]);
  expect(confirmButton()).toHaveAccessibleName("Confirmar 1 letra");
});
it("o botão Confirmar mostra quantas letras estão pendentes", () => {
  open();
  expect(screen.getByTestId("confirm-label")).toHaveTextContent("Passar a vez");
  fireEvent.click(rackButtons()[0]);
  expect(screen.getByTestId("confirm-label")).toHaveTextContent(
    "Confirmar 1 letra",
  );
  fireEvent.click(rackButtons()[0]);
  expect(screen.getByTestId("confirm-label")).toHaveTextContent(
    "Confirmar 2 letras",
  );
});
it("a fase fixa o oponente: a fase 1 é contra o Bolota (fácil), sem escolha do jogador", () => {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), botLevel: "dificil" },
    ready: true,
  });
  mount("/play/vila-1");
  expect(screen.getByText(/DUELO · FÁCIL/)).toBeInTheDocument();
  expect(screen.getByLabelText("Placar")).toHaveTextContent("Bolota");
});
it("retoma banco e letras pendentes ao reabrir a fase", () => {
  open();
  const [letter] = rackLetters();
  fireEvent.click(rackButtons()[0]);
  const after = rackLetters().sort();
  cleanup();
  mount();
  expect(cell(firstRow, firstCol, letter)).toHaveClass("pending");
  expect(rackLetters().sort()).toEqual(after);
});
it.each(["mouse", "touch"])(
  "solta uma letra na casa exata usando %s, sem inserir duas vezes",
  (pointerType) => {
    open();
    const [letter] = rackLetters();
    const cells = positions(firstWord);
    const [r, c] = cells[cells.length - 1].key.split(",").map(Number);
    const tile = dragTo(letter, cell(r, c, "vazia"), pointerType);
    // Browsers may emit a compatibility click after pointerup.
    fireEvent.click(tile, { detail: 1 });
    expect(cell(r, c, letter)).toBeInTheDocument();
    expect(Object.keys(session().letters)).toHaveLength(1);
    expect(rackButtons()).toHaveLength(4);
    fireEvent.click(cell(r, c, letter));
    expect(rackButtons()).toHaveLength(5);
    expect(cell(r, c, "vazia")).toBeInTheDocument();
  },
);
it("cancela solturas fora da grade, em pistas e em casas já confirmadas", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Dica" }));
  const locked = session().hinted![0];
  act(() =>
    usePlayer.setState((st) => {
      const key = Object.keys(st.player.sessions)[0];
      const s = st.player.sessions[key];
      return {
        player: {
          ...st.player,
          sessions: {
            ...st.player.sessions,
            [key]: {
              ...s,
              locked: [locked],
              history: [],
              owners: { [locked]: "p" },
            },
          },
        },
      };
    }),
  );
  const [lr, lc] = locked.split(",").map(Number);
  const before = structuredClone(session());
  for (const target of [
    null,
    screen.getAllByRole("button", { name: /^Pista:/ })[0],
    cell(lr, lc, solution[locked]),
  ]) {
    const tile = dragTo(rackLetters()[0], target);
    fireEvent.click(tile, { detail: 1 });
    expect(session()).toEqual(before);
    expect(document.querySelector(".drag-letter-ghost")).toBeNull();
  }
});
it("soltar numa casa de outra palavra seleciona essa palavra e coloca a letra", () => {
  open();
  // Casa que só pertence a uma palavra diferente da selecionada.
  const owners = (k: string) =>
    level.words.filter((w) => positions(w).some((c) => c.key === k));
  const key = Object.keys(solution).find((k) => {
    const [w, ...rest] = owners(k);
    return w && !rest.length && w.id !== firstWord.id;
  })!;
  const word = owners(key)[0];
  const [r, c] = key.split(",").map(Number);
  const [letter] = rackLetters();
  const tile = dragTo(letter, cell(r, c, "vazia"));
  fireEvent.click(tile, { detail: 1 });
  expect(cell(r, c, letter)).toHaveClass("pending");
  expect(rackButtons()).toHaveLength(4);
  const selected = document.querySelector(".clue-half.selected-clue");
  expect(selected).toHaveTextContent(word.clue);
});
it("soltar sobre uma letra pendente a substitui e devolve a antiga ao banco", () => {
  open();
  const letters = rackLetters();
  const first = letters[0];
  const second = letters.find((l) => l !== first)!;
  const cells = positions(firstWord);
  const [r, c] = cells[cells.length - 1].key.split(",").map(Number);
  dragTo(first, cell(r, c, "vazia"));
  expect(cell(r, c, first)).toBeInTheDocument();
  expect(rackButtons()).toHaveLength(4);
  dragTo(second, cell(r, c, first));
  expect(cell(r, c, second)).toHaveClass("pending");
  expect(rackButtons()).toHaveLength(4);
  expect(rackLetters()).toContain(first);
  expect(Object.keys(session().letters)).toHaveLength(1);
});
it("arrasta uma letra pendente para outra casa sem mexer no banco", () => {
  open();
  const [letter] = rackLetters();
  const cells = positions(firstWord).map((c) => c.key.split(",").map(Number));
  const [r1, c1] = cells[0];
  const [r2, c2] = cells[1];
  dragTo(letter, cell(r1, c1, "vazia"));
  expect(rackButtons()).toHaveLength(4);
  const from = cell(r1, c1, letter);
  vi.spyOn(document, "elementFromPoint").mockReturnValue(cell(r2, c2, "vazia"));
  fireEvent.pointerDown(from, {
    pointerId: 7,
    pointerType: "mouse",
    button: 0,
    clientX: 50,
    clientY: 50,
  });
  fireEvent.pointerMove(from, { pointerId: 7, clientX: 120, clientY: 90 });
  fireEvent.pointerUp(from, { pointerId: 7, clientX: 120, clientY: 90 });
  expect(cell(r2, c2, letter)).toHaveClass("pending");
  expect(cell(r1, c1, "vazia")).toBeInTheDocument();
  expect(rackButtons()).toHaveLength(4);
  expect(Object.keys(session().letters)).toHaveLength(1);
  // Tocar sem arrastar continua devolvendo a letra ao banco.
  fireEvent.click(cell(r2, c2, letter));
  expect(rackButtons()).toHaveLength(5);
});
it("cancela o gesto sem perder letras e continua permitindo toque", () => {
  open();
  const [letter] = rackLetters();
  const tile = rackButtons()[0];
  fireEvent.pointerDown(tile, {
    pointerId: 3,
    button: 0,
    clientX: 50,
    clientY: 500,
  });
  fireEvent.pointerMove(tile, { pointerId: 3, clientX: 100, clientY: 250 });
  fireEvent.pointerCancel(tile, { pointerId: 3 });
  expect(document.querySelector(".drag-letter-ghost")).not.toBeInTheDocument();
  expect(rackButtons()).toHaveLength(5);
  fireEvent.pointerDown(tile, {
    pointerId: 4,
    button: 0,
    clientX: 50,
    clientY: 500,
  });
  fireEvent.pointerUp(tile, { pointerId: 4, clientX: 50, clientY: 500 });
  fireEvent.click(tile);
  expect(cell(firstRow, firstCol, letter)).toBeInTheDocument();
});
it("mantém a ativação por teclado depois de cancelar um arraste", () => {
  open();
  const [letter] = rackLetters();
  const tile = rackButtons()[0];
  fireEvent.pointerDown(tile, {
    pointerId: 3,
    button: 0,
    clientX: 50,
    clientY: 500,
  });
  fireEvent.pointerMove(tile, { pointerId: 3, clientX: 100, clientY: 250 });
  fireEvent.pointerCancel(tile, { pointerId: 3 });
  fireEvent.click(tile, { detail: 0 });
  expect(cell(firstRow, firstCol, letter)).toBeInTheDocument();
});

it("versus: placar, ✓ passa a vez, o oponente joga depois do atraso e devolve a vez", () => {
  vi.useFakeTimers();
  open(100, "/play/vila-1?vs=medio");
  expect(screen.getByText("DUELO · MÉDIO")).toBeInTheDocument();
  expect(screen.getByLabelText("Placar")).toHaveTextContent("Explorador0");
  expect(confirmButton()).toHaveAccessibleName("Passar a vez");
  fireEvent.click(confirmButton());
  expect(session().versus?.turn).toBe("ai");
  expect(screen.getByText("Sabi pensando…")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Dica" })).toBeDisabled();
  expect(rackButtons().every((b) => (b as HTMLButtonElement).disabled)).toBe(
    true,
  );
  act(() => {
    vi.advanceTimersByTime(4000);
  });
  expect(session().versus?.turn).toBe("p");
  expect(session().versus?.rngCount).toBe(1);
  expect(screen.queryByText("Sabi pensando…")).toBeNull();
  expect(screen.getByRole("button", { name: "Dica" })).toBeEnabled();
});
it("versus com zero moedas: partida inteira, pontuação, recompensa única e persistência", () => {
  vi.useFakeTimers();
  open(0, "/play/vila-1?vs=dificil");
  for (let i = 0; i < 300; i++) {
    if (screen.queryByText(/Você venceu|Empate!|venceu/)) break;
    placeCorrectTiles();
    fireEvent.click(confirmButton());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  }
  const done = session("vs:vila-1:dificil");
  expect(screen.getByText(/Você venceu|Empate!|venceu/)).toBeInTheDocument();
  expect(done.claimed).toBe(true);
  const result = player().duels["vs:vila-1:dificil"];
  expect(["win", "draw", "loss"]).toContain(result);
  // Começou com 0 moedas: a derrota não deixa o saldo negativo.
  expect(player().coins).toBe(Math.max(0, economy.duel[result]));
  // Vencer o duelo conclui a fase (estrelas pela parte dos pontos do jogador); empate ou derrota não.
  expect(player().stars["vila-1"]).toBe(
    result === "win" ? duelStars(done.scores) : undefined,
  );
  expect(done.scores.p + done.scores.ai).toBeGreaterThan(0);
  // Recarregar não paga de novo nem muda o resultado.
  cleanup();
  mount("/play/vila-1?vs=dificil");
  // Começou com 0 moedas: a derrota não deixa o saldo negativo.
  expect(player().coins).toBe(Math.max(0, economy.duel[result]));
}, 120_000);

it("reinicia a partida pela barra de cima, só depois de confirmar", () => {
  // O botão fica na barra de cima (Layout), ao lado da engrenagem.
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), tutorialDone: true },
    ready: true,
  });
  mount(undefined, true);
  const restart = screen.getByRole("button", { name: "Reiniciar partida" });
  fireEvent.click(rackButtons()[0]);
  expect(Object.keys(session().letters)).toHaveLength(1);
  const before = session();
  // Pergunta antes; Cancelar não mexe em nada.
  fireEvent.click(restart);
  const dialog = screen.getByRole("alertdialog", {
    name: "Você realmente quer reiniciar a partida?",
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(session()).toBe(before);
  fireEvent.click(restart);
  fireEvent.click(screen.getByRole("button", { name: "Reiniciar" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(session()).not.toBe(before);
  expect(Object.keys(session().letters)).toHaveLength(0);
  expect(session().scores).toEqual({ p: 0, ai: 0 });
});

it("a engrenagem da partida abre os ajustes por cima, sem sair do jogo", () => {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), tutorialDone: true },
    ready: true,
  });
  mount(undefined, true);
  fireEvent.click(rackButtons()[0]);
  const before = session();
  fireEvent.click(screen.getByRole("button", { name: "Configurações" }));
  const dialog = screen.getByRole("dialog", { name: /Configurações/ });
  // Desligar o som vale na hora e a partida continua a mesma.
  fireEvent.click(
    within(dialog).getByRole("checkbox", { name: "Efeitos sonoros" }),
  );
  expect(player().sound).toBe(false);
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Voltar à partida" }),
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(session()).toBe(before);
  expect(rackButtons().length).toBeGreaterThan(0);
});

it("sem reiniciar no Desafio do Dia", () => {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), tutorialDone: true },
    ready: true,
  });
  mount("/play/daily", true);
  expect(
    screen.queryByRole("button", { name: "Reiniciar partida" }),
  ).toBeNull();
});

it("mostra '+N' animado sobre as casas que pontuaram e o brilho nelas, e some depois", () => {
  vi.useFakeTimers();
  open();
  const placed = placeCorrectTiles();
  expect(placed).toBeGreaterThan(0);
  expect(document.querySelector(".score-float")).toBeNull();
  fireEvent.click(confirmButton());
  const floats = [...document.querySelectorAll(".score-float")];
  expect(floats.length).toBeGreaterThan(0);
  // O "+N" é o total da jogada (as casas 2×/3× somam o extra).
  expect(floats[0]).toHaveTextContent(`+${session().scores.p}`);
  expect(floats[0]).toHaveClass("p");
  expect(document.querySelectorAll(".cell.flash")).toHaveLength(placed);
  expect(screen.getByLabelText("Placar")).toHaveTextContent(
    `Explorador${session().scores.p}`,
  );
  act(() => {
    vi.advanceTimersByTime(1200);
  });
  // O rival ainda está pensando (mín. 700 ms); só as animações do jogador devem ter sumido.
  expect(document.querySelector(".score-float.p")).toBeNull();
  expect(document.querySelector(".score-float.bonus")).toBeNull();
});
it("sem animações não há '+N' flutuante (a mensagem continua avisando os pontos)", () => {
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      animations: false,
      tutorialDone: true,
    },
    ready: true,
  });
  mount();
  placeCorrectTiles();
  fireEvent.click(confirmButton());
  expect(document.querySelector(".score-float")).toBeNull();
  expect(chips()).toEqual([["good", expect.stringMatching(/^\+\d+ pontos?$/)]]);
});
