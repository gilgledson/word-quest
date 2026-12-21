import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, it, expect } from "vitest";
import { Route, Routes } from "react-router-dom";
import { resetAutostart } from "../features/FirstHome";
import { Home, Profile } from "../features/pages";
import { levels } from "../data/catalog";
import { PuzzleEngine } from "../game/crossword-engine";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";
afterEach(cleanup);
// O setup dos testes desliga o início direto; os testes do fim deste arquivo religam.
it("quem acabou de chegar vê só o convite para a primeira fase", () => {
  usePlayer.setState({ player: structuredClone(initialPlayer), ready: true });
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("link", { name: /Jogar primeira fase/ }),
  ).toHaveAttribute("href", "/play/vila-1");
  expect(
    screen.getByRole("heading", { level: 1, name: "Vila das Palavras" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Resolva pistas e monte palavras.")).toBeVisible();
  // Uma escolha só: nada de mapa, duelo, liga, vídeo ou loja antes da primeira vitória.
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.queryByRole("link", { name: /^Jogar: / })).toBeNull();
  expect(screen.queryByRole("link", { name: /Duelo/ })).toBeNull();
});
it("depois da primeira vitória a tela inicial completa volta; a arte do mundo abre a fase", () => {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), stars: { "vila-1": 1 } },
    ready: true,
  });
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
  expect(screen.queryByText("Resolva pistas e monte palavras.")).toBeNull();
  // Sem o mapa das fases: a arte do mundo leva direto à próxima fase, como o botão.
  expect(
    screen.getByRole("link", { name: "Jogar: Vila das Palavras" }),
  ).toHaveAttribute("href", "/play/vila-2");
  expect(
    screen.getByRole("link", { name: /Continuar aventura/ }),
  ).toHaveAttribute("href", "/play/vila-2");
  // Os cards soltos de Desafio do Dia e mapa saíram da home (o Diário fica no menu).
  expect(screen.queryByRole("link", { name: /Desafio do Dia/ })).toBeNull();
});
it("quem já venceu um duelo, mesmo sem vencer fase, vê a tela inicial completa; perder não muda a tela", () => {
  const game = { puzzleId: "x", p: 1, ai: 2, date: "2026-12-10" };
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      history: [{ ...game, result: "loss" }],
    },
    ready: true,
  });
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
  expect(screen.getByText("Resolva pistas e monte palavras.")).toBeVisible();
  cleanup();
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      history: [{ ...game, result: "win" }],
    },
    ready: true,
  });
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
  expect(screen.queryByText("Resolva pistas e monte palavras.")).toBeNull();
  expect(screen.getByRole("link", { name: /^Jogar: / })).toBeInTheDocument();
});
it("a fase não tem escolha de oponente: o link da campanha é só o da fase", () => {
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      botLevel: "dificil",
      stars: { "vila-1": 1 },
    },
    ready: true,
  });
  const { container } = render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("link", { name: /Continuar aventura/ }),
  ).toHaveAttribute("href", "/play/vila-2");
  // No card do mundo não há escolha de oponente (o "Duelo online" do topo é outra coisa).
  const world = container.querySelector<HTMLElement>(".world-card")!;
  expect(within(world).queryByRole("link", { name: /Duelo/ })).toBeNull();
});
it("o perfil mostra os rivais (sem seletor): cada fase tem o seu e o último de cada mundo é o chefe", () => {
  usePlayer.setState({ player: structuredClone(initialPlayer), ready: true });
  render(
    <MemoryRouter>
      <Profile />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("tab", { name: "Rivais" }));
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  const list = screen.getByRole("list", { name: "Rivais" });
  expect(list.querySelectorAll("li")).toHaveLength(31);
  expect(list).toHaveTextContent("Bolota");
  expect(list).toHaveTextContent("Chefe · Médio · Cuidadoso");
  expect(list).toHaveTextContent("Capitão Polvo");
});
it("o botão principal diz o que o toque faz: jogar, continuar ou retomar", () => {
  const open = (patch: Partial<typeof initialPlayer>) => {
    cleanup();
    usePlayer.setState({
      player: { ...structuredClone(initialPlayer), ...patch },
      ready: true,
    });
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
  };
  // Quem já venceu a fase 1 continua na fase 2.
  open({ stars: { [levels[0].id]: 2 } });
  expect(
    screen.getByRole("link", { name: /Continuar aventura/ }),
  ).toHaveAttribute("href", `/play/${levels[1].id}`);
  // Partida da próxima fase com letras confirmadas: retomar.
  const fresh = new PuzzleEngine(levels[0]).start("k", "facil");
  const begun = { ...fresh, locked: ["1,1"] };
  open({ sessions: { [`vs:${levels[0].id}:facil`]: begun } });
  expect(screen.getByRole("link", { name: /Retomar partida/ })).toHaveAttribute(
    "href",
    `/play/${levels[0].id}`,
  );
  // Sessão aberta sem nenhuma letra confirmada não conta como partida começada.
  open({ sessions: { [`vs:${levels[0].id}:facil`]: fresh } });
  expect(
    screen.getByRole("link", { name: /Jogar primeira fase/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { level: 1, name: "Vila das Palavras" }),
  ).toBeInTheDocument();
  // A Loja saiu da home (fica no "+" das moedas, no topo).
  expect(screen.queryByRole("link", { name: /Loja de itens/ })).toBeNull();
});
it("o card 'Duelo online' fica em destaque: Jogar agora abre a busca, Convidar amigo o lobby, com o banner fixo do duelo", async () => {
  const { memoryBackend, setOnlineBackend } =
    await import("../services/online");
  setOnlineBackend(memoryBackend().as("eu"));
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      avatar: "latina",
      stars: { "vila-1": 1 },
    },
    ready: true,
  });
  const { container } = render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("link", { name: /Duelo online: jogar agora/ }),
  ).toHaveAttribute("href", "/online/procurar");
  expect(screen.getByRole("link", { name: "Convidar amigo" })).toHaveAttribute(
    "href",
    "/online",
  );
  const faces = [...container.querySelectorAll(".duel-face")].map((i) =>
    i.getAttribute("src"),
  );
  // Banner fixo: não muda com o avatar (nem a moldura) do jogador.
  expect(faces).toEqual([
    "/art/opponents/jogador-happy.webp",
    "/art/opponents/latina-happy.webp",
  ]);
  setOnlineBackend(undefined);
});

it("a trilha mostra as fases do mundo atual: vencidas, a de agora e as que faltam, com o total da Aventura", async () => {
  const { worldProgress } = await import("../features/WorldCard");
  const stars = Object.fromEntries(levels.slice(0, 3).map((l) => [l.id, 2]));
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), stars },
    ready: true,
  });
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
  const steps = screen.getAllByRole("listitem", { name: /^Fase \d/ });
  expect(steps.map((s) => s.className.split(" ")[1])).toEqual([
    "done",
    "done",
    "done",
    "current",
    "pending",
  ]);
  expect(steps[3]).toHaveAttribute("aria-current", "step");
  expect(screen.getByText("Fase 4 de 5")).toBeInTheDocument();
  expect(screen.getByText("Aventura: 3/50 fases")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Baú fechado/ })).toBeVisible();
  expect(
    screen.getByRole("link", { name: /Continuar aventura/ }),
  ).toHaveAttribute("href", `/play/${levels[3].id}`);
  // Ao vencer o mundo, a trilha passa para o próximo.
  const five = Object.fromEntries(levels.slice(0, 5).map((l) => [l.id, 1]));
  const w2 = worldProgress(five);
  expect(w2.number).toBe(2);
  expect(w2.world.id).toBe(levels[5].world);
  expect(w2.steps.map((s) => s.state)).toEqual([
    "current",
    "pending",
    "pending",
    "pending",
    "pending",
  ]);
  // Quinta fase de um mundo.
  const nine = Object.fromEntries(levels.slice(0, 9).map((l) => [l.id, 1]));
  expect(worldProgress(nine).steps.at(-1)?.state).toBe("current");
});
it("com a Aventura toda vencida o card vira a Torre das Palavras, sem fase inexistente", () => {
  const stars = Object.fromEntries(levels.map((l) => [l.id, 3]));
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      stars,
      tower: { best: 6, attempts: 0, seed: 1 },
    },
    ready: true,
  });
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
  expect(screen.getByText("Aventura completa!")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Torre das Palavras" }),
  ).toBeInTheDocument();
  expect(screen.getByText("ANDAR 7")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Subir/ })).toHaveAttribute(
    "href",
    "/torre",
  );
  expect(screen.queryByText(/Fase \d de/)).toBeNull();
});
it("cada mundo da Aventura tem a própria cena no card (e o arquivo existe)", async () => {
  const { worldArt } = await import("../features/WorldCard");
  const { maps } = await import("../data/catalog");
  const { existsSync } = await import("node:fs");
  const scenes = maps.map((m) => worldArt(m).src);
  expect(new Set(scenes).size).toBe(maps.length);
  // O card não repete o fundo da tela inicial.
  expect(scenes).not.toContain("/art/village-approved-v1.webp");
  for (const src of scenes) expect(existsSync(`public${src}`)).toBe(true);
  // Um mundo novo vindo do conteúdo, sem cena própria, usa a arte do mapa.
  expect(worldArt({ id: "novo", art: "/x.jpg" }).src).toBe("/x.jpg");
});

const AutoApp = () => (
  <Routes>
    <Route path="/" element={<Home />} />
    <Route path="/play/:id" element={<p>partida {"vila-1"}</p>} />
  </Routes>
);
it("quem abre o app pela primeira vez cai direto na fase 1; ao voltar, vê a tela simples", () => {
  resetAutostart();
  localStorage.removeItem("wordquest.autostart");
  usePlayer.setState({ player: structuredClone(initialPlayer), ready: true });
  const first = render(
    <MemoryRouter initialEntries={["/"]}>
      <AutoApp />
    </MemoryRouter>,
  );
  expect(screen.getByText("partida vila-1")).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: /Jogar primeira fase/ }),
  ).toBeNull();
  first.unmount();
  // Voltou da partida na mesma abertura do app: a tela simples aparece normalmente.
  render(
    <MemoryRouter initialEntries={["/"]}>
      <AutoApp />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("link", { name: /Jogar primeira fase/ }),
  ).toBeInTheDocument();
});
it("quem já começou uma partida não é levado direto: vê a tela simples", () => {
  resetAutostart();
  localStorage.removeItem("wordquest.autostart");
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      sessions: { "vs:vila-1:1": { locked: [], claimed: false } } as never,
    },
    ready: true,
  });
  render(
    <MemoryRouter initialEntries={["/"]}>
      <AutoApp />
    </MemoryRouter>,
  );
  expect(screen.queryByText("partida vila-1")).toBeNull();
  expect(
    screen.getByRole("link", { name: /Jogar primeira fase/ }),
  ).toBeInTheDocument();
});
it("com o início direto desligado, o novato vê a tela simples", () => {
  usePlayer.setState({ player: structuredClone(initialPlayer), ready: true });
  render(
    <MemoryRouter initialEntries={["/"]}>
      <AutoApp />
    </MemoryRouter>,
  );
  expect(screen.queryByText("partida vila-1")).toBeNull();
});
