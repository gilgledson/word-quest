import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { levels, today } from "../data/catalog";
import { FeedbackDialog, FeedbackFlow } from "../features/Feedback";
import { CHRISTMAS_UNTIL } from "../game/frames";
import {
  FEEDBACK_GAP_DAYS,
  feedbackDue,
  isLoyal,
  setFeedbackSender,
  type FeedbackRow,
} from "../services/feedback";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/firebaseConfig", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/firebaseConfig")>()),
  onlineConfigured: true,
}));
vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});

const DAY = 86_400_000;
const NOW = CHRISTMAS_UNTIL + 10 * DAY; // depois do presente de Natal, que tem janela própria

/** Jogador fiel: venceu 10 fases e jogou em dois dias diferentes. */
const loyal = (over: Partial<Player> = {}): Player => ({
  ...structuredClone(initialPlayer),
  tutorialDone: true,
  reminders: false,
  stars: Object.fromEntries(levels.slice(0, 10).map((l) => [l.id, 3])),
  history: [
    {
      puzzleId: "a",
      result: "win",
      p: 10,
      ai: 5,
      date: "2027-01-01T10:00:00Z",
    },
    {
      puzzleId: "b",
      result: "win",
      p: 10,
      ai: 5,
      date: "2027-01-03T10:00:00Z",
    },
  ],
  ...over,
});

afterEach(() => {
  cleanup();
  setFeedbackSender(undefined);
  vi.useRealTimers();
});

describe("caixa de sugestões (regras)", () => {
  it("só pede a quem é fiel: venceu bastante e voltou em outro dia", () => {
    expect(isLoyal(loyal())).toBe(true);
    expect(isLoyal(loyal({ stars: {} }))).toBe(false);
    expect(isLoyal(loyal({ history: loyal().history.slice(0, 1) }))).toBe(
      false,
    );
    expect(feedbackDue(loyal({ tutorialDone: false }), NOW)).toBe(false);
  });
  it("quem já mandou não é mais perguntado; quem disse 'Agora não' só depois de 30 dias, no máximo 2 vezes", () => {
    expect(feedbackDue(loyal(), NOW)).toBe(true);
    expect(feedbackDue(loyal({ feedbackSent: "2027-01-01" }), NOW)).toBe(false);
    const asked = new Date(NOW - 5 * DAY).toISOString();
    expect(feedbackDue(loyal({ feedbackAsks: [asked] }), NOW)).toBe(false);
    const old = new Date(NOW - (FEEDBACK_GAP_DAYS + 1) * DAY).toISOString();
    expect(feedbackDue(loyal({ feedbackAsks: [old] }), NOW)).toBe(true);
    expect(feedbackDue(loyal({ feedbackAsks: [old, old] }), NOW)).toBe(false);
  });
  it("a regra do banco: só o dono grava, uma por dia, texto de 5 a 1000 letras, ninguém lê", () => {
    const rules = JSON.parse(readFileSync("database.rules.json", "utf8"));
    const f = rules.rules.feedback;
    expect(f.$uid[".read"]).toBeUndefined();
    expect(f.$uid.$day[".write"]).toBe(
      "auth != null && auth.uid === $uid && !data.exists()",
    );
    expect(f.$uid.$day.text[".validate"]).toContain("length >= 5");
    expect(f.$uid.$day.text[".validate"]).toContain("length <= 1000");
    expect(f.$uid.$day.$other[".validate"]).toBe(false);
  });
});

describe("caixa de sugestões (telas)", () => {
  let sent: { day: string; row: FeedbackRow }[];
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    sent = [];
    setFeedbackSender(async (day, row) => {
      sent.push({ day, row });
    });
  });
  const setPlayer = (p: Player) =>
    usePlayer.setState({
      player: {
        ...p,
        loginReward: { last: today(), day: 1 },
      },
    });

  it("na tela inicial, o jogador fiel vê o pedido, escreve e envia", async () => {
    setPlayer(loyal());
    render(<FeedbackFlow />);
    expect(screen.getByRole("dialog", { name: /sugestões/i })).toBeTruthy();
    expect(usePlayer.getState().player.feedbackAsks).toHaveLength(1);
    const send = screen.getByRole("button", { name: "Enviar sugestão" });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Sua sugestão ou opinião"), {
      target: { value: "  Queria um modo sem rival  " },
    });
    await act(async () => {
      fireEvent.click(send);
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].day).toBe(today());
    expect(sent[0].row).toMatchObject({
      text: "Queria um modo sem rival",
      source: "home",
      lang: "pt",
      levels: 10,
    });
    expect(screen.getByText("Muito obrigado!")).toBeTruthy();
    expect(usePlayer.getState().player.feedbackSent).toBeTruthy();
  });
  it("sem conexão, avisa e mantém o texto para tentar de novo", async () => {
    setFeedbackSender(() => Promise.reject(new Error("offline")));
    setPlayer(loyal());
    render(<FeedbackDialog source="settings" onClose={() => {}} />);
    const box = screen.getByLabelText("Sua sugestão ou opinião");
    fireEvent.change(box, { target: { value: "Mais temas, por favor" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Enviar sugestão" }));
    });
    expect(screen.getByRole("alert").textContent).toMatch(/internet/);
    expect((box as HTMLTextAreaElement).value).toBe("Mais temas, por favor");
    expect(usePlayer.getState().player.feedbackSent).toBeUndefined();
  });
  it("não aparece para quem ainda não é fiel nem antes da recompensa do dia", () => {
    setPlayer(loyal({ stars: {} }));
    render(<FeedbackFlow />);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    usePlayer.setState({ player: loyal() }); // recompensa de hoje ainda não pega
    render(<FeedbackFlow />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("'Agora não' fecha sem enviar", () => {
    setPlayer(loyal());
    render(<FeedbackFlow />);
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent).toHaveLength(0);
  });
});
