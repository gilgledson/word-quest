import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, describe, it, expect, vi } from "vitest";
import { Campaign, Casual, Daily, Profile } from "../features/pages";
import { ResultSheet } from "../features/puzzle/ResultSheet";
import { levels, today } from "../data/catalog";
import { OPPONENTS } from "../game/opponents";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";

afterEach(() => cleanup());
const open = (ui: React.ReactElement, patch = {}) => {
  usePlayer.setState({
    player: { ...structuredClone(initialPlayer), ...patch },
    ready: true,
  });
  render(
    <MemoryRouter>
      <Routes>
        <Route path="*" element={ui} />
      </Routes>
    </MemoryRouter>,
  );
};

describe("mapa", () => {
  it("a 5ª fase de cada mundo é marcada como chefe, com o nome dele", () => {
    open(<Campaign world="vila" />);
    const boss = screen.getByRole("link", { name: /Fase 5, chefe/ });
    expect(boss.closest("li")).toHaveClass("boss");
    expect(
      screen.getAllByRole("listitem").filter((li) => li.matches(".boss")),
    ).toHaveLength(1);
  });
  it("o portão diz quantas fases faltam e as estrelas do mundo", () => {
    const stars = { [levels[0].id]: 3, [levels[1].id]: 2 };
    open(<Campaign world="vila" />, { stars });
    expect(screen.getByText(/Faltam 3 fases · ★ 5\/15/)).toBeInTheDocument();
  });
});

describe("páginas secundárias", () => {
  it("Casual mostra a barra de progresso de cada tema", () => {
    open(<Casual />);
    const bars = screen.getAllByRole("progressbar");
    expect(bars.length).toBeGreaterThanOrEqual(4);
    expect(bars[0]).toHaveAttribute("aria-valuenow", "0");
  });
  it("Diário diferencia concluído, hoje e dias futuros", () => {
    const [y, m, d] = today().split("-").map(Number);
    const iso = (n: number) =>
      `${y}-${String(m).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
    const daily = d >= 3 ? [iso(d - 2), iso(d - 1), iso(d)] : [iso(d)];
    open(<Daily />, { daily });
    expect(
      screen.getByLabelText(new RegExp(`Dia ${d}: concluído`)),
    ).toHaveClass("today", "done");
    // A faixa mostra só a semana de hoje (domingo a sábado).
    const weekday = new Date(y, m - 1, d).getDay();
    const tomorrow = new Date(y, m - 1, d + 1).getDate();
    if (weekday < 6)
      expect(
        screen.getByLabelText(`Dia ${tomorrow}: ainda indisponível`),
      ).toHaveClass("future");
    // A sequência fica no 🔥 do topo do app, não mais na tela do Diário.
    // Hoje já vencido: o botão deixa de prometer a recompensa.
    expect(screen.queryByText("+40 ao vencer")).toBeNull();
  });
  it("Diário diz que só a vitória rende e marca os dias passados sem vitória", () => {
    const [y, m, d] = today().split("-").map(Number);
    open(<Daily />, { daily: [] });
    expect(screen.getByText("+40 ao vencer")).toBeInTheDocument();
    const weekday = new Date(y, m - 1, d).getDay();
    const yesterday = new Date(y, m - 1, d - 1).getDate();
    if (weekday > 0)
      expect(
        screen.getByLabelText(`Dia ${yesterday}: não vencido`),
      ).toHaveClass("missed");
    expect(screen.getByLabelText(`Dia ${d}: disponível hoje`)).not.toHaveClass(
      "missed",
    );
  });
  it("Diário mostra a semana de domingo a sábado e volta semanas com a seta", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T15:00:00Z"));
    try {
      open(<Daily />, { daily: ["2026-12-14", "2026-12-07"] });
      expect(
        screen.getByRole("heading", { name: "Dezembro" }),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Dia 13: não vencido")).toHaveClass(
        "missed",
      );
      expect(screen.getByLabelText("Dia 14: concluído")).toHaveClass("done");
      expect(screen.getByLabelText("Dia 19: ainda indisponível")).toHaveClass(
        "future",
      );
      expect(
        screen.getByRole("button", { name: "Próxima semana" }),
      ).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
      expect(screen.getByLabelText("Dia 7: concluído")).toHaveClass("done");
      expect(screen.queryByLabelText(/Dia 14:/)).toBeNull();
      expect(
        screen.getByRole("button", { name: "Próxima semana" }),
      ).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });
  it("Perfil traz as conquistas: fases, estrelas e duelos", () => {
    open(<Profile />, {
      stars: { [levels[0].id]: 3 },
      duels: { a: "win", b: "win", c: "loss", d: "draw" },
      daily: ["2026-01-01"],
    });
    // Quem você é vem antes das conquistas.
    const identity = screen.getByLabelText("Você");
    const box = screen.getByLabelText("Seu progresso");
    expect(
      identity.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Aventura" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Duelos" })).toBeInTheDocument();
    expect(box).toHaveTextContent("Fases1/50");
    expect(box).toHaveTextContent("Estrelas3/150");
    expect(box).toHaveTextContent("Vitórias2");
    expect(box).toHaveTextContent("Empates1");
    expect(box).toHaveTextContent("Derrotas1");
    expect(box).toHaveTextContent("Desafios do dia1");
  });
});

describe("cartão de vitória", () => {
  const base = {
    result: "win" as const,
    rival: OPPONENTS[0],
    mood: "happy" as const,
    moodKey: 1,
    scores: { p: 12, ai: 5 },
    coins: 50,
    stars: 2,
    enabled: false,
    playerName: "Você",
    playerFace: { id: "jogador" },
    daily: false,
    casual: false,
    online: false,
    backTo: "/map",
    onNext: () => {},
    onReplay: () => {},
  };
  it("mostra o próximo rival e o mundo desbloqueado", () => {
    render(
      <MemoryRouter>
        <ResultSheet
          {...base}
          nextTo="/play/vila-2"
          nextRival="Sabi"
          unlocked="Floresta dos Enigmas"
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Floresta dos Enigmas",
    );
    // O próximo rival vai dentro do botão "Próxima fase".
    expect(
      screen.getByRole("link", { name: /Próxima fase · vs Sabi/ }),
    ).toBeInTheDocument();
  });
  it("desafio do dia: uma chance por dia, sem revanche", () => {
    render(
      <MemoryRouter>
        <ResultSheet {...base} result="loss" daily backTo="/daily" />
      </MemoryRouter>,
    );
    expect(
      screen.queryByRole("button", { name: /Revanche|Tentar/ }),
    ).toBeNull();
    expect(screen.queryByText("Revanche")).toBeNull();
    expect(screen.getByText(/Uma chance por dia/)).toBeInTheDocument();
  });
  it("sem os dados novos, o cartão continua igual", () => {
    render(
      <MemoryRouter>
        <ResultSheet {...base} />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/vs /)).toBeNull();
  });
});
