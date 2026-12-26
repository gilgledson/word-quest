import { readFileSync } from "node:fs";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeAt,
  closeDay,
  DAILY_PRIZES,
  DAILY_SCORE_CAP,
  dateOpen,
  datesToClose,
  finishProblem,
  markRunDone,
  MIN_MATCH_MS,
  rankDay,
  rowLooks,
} from "../../functions/dailyRank.js";
import { messageFor } from "../../functions/lib.js";
import { afterAccountSwitch } from "../game/accountSwitch";
import { dayBefore, setDailyRecord } from "../game/dailyRank";
import {
  DailyRankCard,
  DailyRankMatchNote,
  DailyRankResultFlow,
  PODIUM_ART,
  useDailyRank,
} from "../features/DailyRank";
import {
  chooseDailyRank,
  finishDailyRank,
  memoryDailyRank,
  reportStartFailure,
  setDailyRankBackend,
  startDailyRank,
  syncDailyRank,
  type DailyRankBackend,
} from "../services/dailyRank";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
const tracked = vi.hoisted(() => [] as [string, Record<string, unknown>][]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params: Record<string, unknown> = {}) =>
      tracked.push([name, params]),
  };
});
afterEach(() => {
  cleanup();
  setDailyRankBackend(undefined);
  useDailyRank.setState({
    status: "idle",
    date: undefined,
    me: undefined,
    top: [],
    size: 0,
    myRank: undefined,
    sending: false,
    result: undefined,
  });
  tracked.length = 0;
});

const H = 60 * 60 * 1000;
/** 15/12/2026 12:00 em Brasília. */
const NOON = Date.UTC(2026, 11, 15, 15);
const DAY = "2026-12-15";

describe("regras do ranking diário", () => {
  it("em português o dia é o de Brasília; em inglês e espanhol, qualquer fuso", () => {
    expect(dateOpen("pt", DAY, NOON)).toBe(true);
    // 01:00 UTC do dia 16 ainda é 22:00 do dia 15 em Brasília.
    expect(dateOpen("pt", DAY, Date.UTC(2026, 11, 16, 1))).toBe(true);
    expect(dateOpen("pt", DAY, Date.UTC(2026, 11, 16, 3))).toBe(false);
    expect(dateOpen("pt", "2026-12-16", NOON)).toBe(false);
    // Em inglês o dia 16 já começou em UTC+14 e o dia 14 ainda não acabou em UTC−12.
    expect(dateOpen("en", "2026-12-16", NOON)).toBe(true);
    expect(dateOpen("en", "2026-12-14", Date.UTC(2026, 11, 15, 11))).toBe(true);
    expect(dateOpen("en", "2026-12-14", Date.UTC(2026, 11, 15, 12))).toBe(
      false,
    );
    expect(dateOpen("es", "2026-12-17", NOON)).toBe(false);
    expect(dateOpen("pt", "15/12/2026", NOON)).toBe(false);
    expect(dateOpen("pt", "2026-02-30", NOON)).toBe(false);
  });

  it("fecha à meia-noite de Brasília (pt) e às 12:00 UTC do dia seguinte (es/en)", () => {
    expect(new Date(closeAt("pt", DAY)).toISOString()).toBe(
      "2026-12-16T03:00:00.000Z",
    );
    expect(new Date(closeAt("es", DAY)).toISOString()).toBe(
      "2026-12-16T12:00:00.000Z",
    );
    // As duas rodadas da Function: 03:05 fecha o português; 12:05, os outros.
    const at0305 = Date.UTC(2026, 11, 16, 3, 5);
    expect(datesToClose("pt", at0305)).toContain(DAY);
    expect(datesToClose("en", at0305)).not.toContain(DAY);
    expect(datesToClose("en", Date.UTC(2026, 11, 16, 12, 5))).toContain(DAY);
    // Quando o dia fecha, o servidor não aceita mais pontos dele.
    for (const lang of ["pt", "en", "es", "fr"])
      expect(dateOpen(lang, DAY, closeAt(lang, DAY))).toBe(false);
  });

  it("marca o fim sem cancelar a transação no primeiro passo (cache vazio)", () => {
    // 1º passo do Realtime Database: cache local vazio. Cancelar aqui recusava todo fim.
    expect(markRunDone(null, NOON)).toBeNull();
    expect(markRunDone(undefined, NOON)).toBeNull();
    // 2º passo, com o valor real do servidor.
    expect(markRunDone({ startedAt: NOON - 60_000 }, NOON)).toEqual({
      startedAt: NOON - 60_000,
      done: NOON,
    });
    // Já terminada ou sem início: cancela.
    expect(markRunDone({ startedAt: 1, done: 2 }, NOON)).toBeUndefined();
    expect(markRunDone({}, NOON)).toBeUndefined();
  });

  it("recusa partida sem início, repetida, rápida demais ou com pontos impossíveis", () => {
    const run = { startedAt: NOON - 2 * MIN_MATCH_MS };
    const base = {
      lang: "pt",
      date: DAY,
      score: 30,
      run,
      closed: false,
      now: NOON,
    };
    expect(finishProblem(base)).toBeUndefined();
    expect(finishProblem({ ...base, run: null })).toBe("not_started");
    expect(finishProblem({ ...base, run: { ...run, done: NOON - 1 } })).toBe(
      "already",
    );
    expect(finishProblem({ ...base, run: { startedAt: NOON - 10_000 } })).toBe(
      "too_fast",
    );
    expect(finishProblem({ ...base, score: DAILY_SCORE_CAP + 1 })).toBe(
      "score",
    );
    expect(finishProblem({ ...base, score: 12.5 })).toBe("score");
    expect(finishProblem({ ...base, score: -1 })).toBe("score");
    expect(finishProblem({ ...base, closed: true })).toBe("closed");
    expect(finishProblem({ ...base, date: "2026-12-14" })).toBe("closed");
  });

  it("limita o nome, o avatar e a moldura da linha", () => {
    expect(
      rowLooks({ name: "x".repeat(50), avatar: "panda", plus: "sim" }),
    ).toEqual({ name: "x".repeat(30), avatar: "panda" });
    expect(rowLooks({ name: "  ", frame: "ouro", plus: true })).toEqual({
      name: "?",
      avatar: "jogador",
      frame: "ouro",
      plus: true,
    });
  });

  it("ordena por pontos, depois pela partida mais curta, e paga 60/40/20 a quem tem Play Games", () => {
    const rows = [
      { uid: "a", score: 30, ms: 90_000, at: 5 },
      { uid: "b", score: 40, ms: 120_000, at: 3 },
      { uid: "c", score: 30, ms: 80_000, at: 9 },
      { uid: "d", score: 10, ms: 60_000, at: 1 },
    ];
    expect(rankDay(rows).map((r) => r.uid)).toEqual(["b", "c", "a", "d"]);
    const results = closeDay(rows, new Set(["b", "a", "d"]));
    expect(results.map((r) => [r.uid, r.rank, r.coins])).toEqual([
      ["b", 1, DAILY_PRIZES[0]],
      ["c", 2, 0],
      ["a", 3, DAILY_PRIZES[2]],
      ["d", 4, 0],
    ]);
    expect(DAILY_PRIZES).toEqual([60, 40, 20]);
    // No pódio sem Play Games: fica no lugar, sem moedas, e o app explica por quê.
    expect(results[1].noPlay).toBe(true);
    expect(results.every((r) => r.size === 4)).toBe(true);
  });

  it("paga mesmo com um jogador só (sem mínimo) e não paga pódio com 0 pontos", () => {
    expect(closeDay([{ uid: "a", score: 5 }], new Set(["a"]))[0].coins).toBe(
      60,
    );
    const zero = closeDay([{ uid: "a", score: 0 }], new Set(["a"]))[0];
    expect(zero.coins).toBe(0);
    expect(zero.noPlay).toBeUndefined();
  });

  it("o aviso vai para todos que jogaram, com a posição e as moedas", () => {
    const notice = (result: { rank: number; size: number; coins: number }) => ({
      uid: "a",
      kind: "dailyRank" as const,
      code: `diario-${DAY}`,
      rival: "",
      result,
    });
    expect(messageFor(notice({ rank: 1, size: 9, coins: 60 }), "pt")).toEqual({
      title: "Você ficou em 1º no desafio de ontem! 🏆",
      body: "+60 moedas te esperam. O desafio de hoje já começou!",
    });
    expect(
      messageFor(notice({ rank: 12, size: 85, coins: 0 }), "pt").title,
    ).toBe("Você ficou em 12º de 85 no desafio de ontem");
    expect(
      messageFor(notice({ rank: 2, size: 5, coins: 40 }), "en").title,
    ).toContain("#2");
    expect(
      messageFor(notice({ rank: 7, size: 20, coins: 0 }), "es").title,
    ).toContain("puesto 7 de 20");
  });

  it("o app não grava no ranking: só lê (com índice por pontos) e o resultado é só do dono", () => {
    const rules = JSON.parse(readFileSync("database.rules.json", "utf8")).rules;
    const day = rules.dailyRank.$lang.$date;
    expect(day[".read"]).toBe("auth != null");
    expect(day[".indexOn"]).toEqual(["score"]);
    expect(JSON.stringify(rules.dailyRank)).not.toContain(".write");
    expect(rules.dailyRun).toBeUndefined();
    expect(rules.dailyRankResult.$lang.$date.$uid[".read"]).toBe(
      "auth != null && auth.uid === $uid",
    );
    expect(rules.playLinks[".indexOn"]).toEqual(["uid"]);
  });
});

/** Um aparelho com o servidor em memória. */
function device(server: ReturnType<typeof memoryDailyRank>, uid: string) {
  let p: Player = {
    ...structuredClone(initialPlayer),
    name: uid,
    avatar: "panda",
  };
  const deps = {
    get: () => p,
    update: (fn: (p: Player) => Player) => void (p = fn(p)),
  };
  const backend = server.as(uid);
  const connect = () => setDailyRankBackend(backend);
  return {
    deps,
    get player() {
      return p;
    },
    async start(played = false) {
      connect();
      await startDailyRank(deps, {
        date: DAY,
        seed: `daily:${DAY}:medio`,
        sessionKey: `daily:${DAY}:medio`,
        played,
      });
    },
    /** Fim da partida + "Enviar ao ranking" (o envio é opcional). */
    async finish(score: number) {
      connect();
      await finishDailyRank(deps, DAY, score);
      await chooseDailyRank(deps, DAY, true, "resultado");
    },
    async sync(now: number) {
      connect();
      return syncDailyRank(deps, now);
    },
  };
}

describe("ranking diário no aparelho", () => {
  it("a primeira partida entra no ranking; a segunda é treino", async () => {
    const clock = { now: NOON };
    const server = memoryDailyRank(() => clock.now);
    const ana = device(server, "ana");
    const bia = device(server, "bia");
    await ana.start();
    await bia.start();
    expect(ana.player.dailyRank?.[DAY]).toEqual({
      lang: "pt",
      state: "started",
    });
    clock.now += 3 * 60_000;
    await ana.finish(25);
    await bia.finish(31);
    expect(ana.player.dailyRank?.[DAY]).toMatchObject({
      state: "done",
      score: 25,
      rank: 1,
      size: 1,
    });
    expect(bia.player.dailyRank?.[DAY]).toMatchObject({ rank: 1, size: 2 });
    expect(tracked.filter(([n]) => n === "daily_rank_submitted")).toHaveLength(
      2,
    );
    // Outro aparelho da Ana (sem o registro): o servidor diz que hoje já valeu.
    const ana2 = device(server, "ana");
    await ana2.start();
    expect(ana2.player.dailyRank?.[DAY]).toMatchObject({
      state: "practice",
      reason: "already",
    });
  });

  it("partida com jogadas feitas antes do ranking não vale", async () => {
    const server = memoryDailyRank(() => NOON);
    const ana = device(server, "ana");
    await ana.start(true);
    expect(ana.player.dailyRank?.[DAY]).toMatchObject({
      state: "practice",
      reason: "before",
    });
  });

  it('o "Jogar de novo" (outra semente) não chama o servidor', async () => {
    const server = memoryDailyRank(() => NOON);
    const ana = device(server, "ana");
    setDailyRankBackend(server.as("ana"));
    await startDailyRank(ana.deps, {
      date: DAY,
      seed: `daily:${DAY}:medio:123`,
      sessionKey: `daily:${DAY}:medio`,
      played: false,
    });
    expect(ana.player.dailyRank).toBeUndefined();
  });

  it("partida rápida demais é recusada e vira treino (com medição do motivo)", async () => {
    const clock = { now: NOON };
    const server = memoryDailyRank(() => clock.now);
    const ana = device(server, "ana");
    await ana.start();
    clock.now += 5_000;
    await ana.finish(40);
    expect(ana.player.dailyRank?.[DAY]).toMatchObject({
      state: "practice",
      reason: "too_fast",
    });
    expect(tracked).toContainEqual([
      "daily_rank_rejected",
      { reason: "too_fast", score: 40 },
    ]);
  });

  it('o envio é opcional: sem escolha nada vai; "Agora não" vira treino', async () => {
    const clock = { now: NOON };
    const server = memoryDailyRank(() => clock.now);
    const ana = device(server, "ana");
    const bia = device(server, "bia");
    await ana.start();
    await bia.start();
    clock.now += 2 * 60_000;
    setDailyRankBackend(server.as("ana"));
    await finishDailyRank(ana.deps, DAY, 30);
    // Terminou, mas ainda não escolheu: nada vai ao servidor, nem no sync.
    await ana.sync(clock.now);
    expect(ana.player.dailyRank?.[DAY]).toEqual({
      lang: "pt",
      state: "started",
      score: 30,
    });
    await chooseDailyRank(ana.deps, DAY, false, "resultado");
    expect(ana.player.dailyRank?.[DAY]).toMatchObject({
      state: "practice",
      reason: "declined",
      choice: "skip",
    });
    // A escolha é uma só: depois de recusar, "Enviar" não faz nada.
    await chooseDailyRank(ana.deps, DAY, true, "diario");
    expect(ana.player.dailyRank?.[DAY]?.state).toBe("practice");
    await bia.finish(20);
    expect(await server.as("bia").count("pt", DAY)).toBe(1);
  });

  it("sem internet no fim, os pontos esperam e vão no próximo sync", async () => {
    const clock = { now: NOON };
    const server = memoryDailyRank(() => clock.now);
    const ana = device(server, "ana");
    await ana.start();
    clock.now += 2 * 60_000;
    const real = server.as("ana");
    const offline: DailyRankBackend = {
      ...real,
      finish: () => Promise.reject(new Error("offline")),
    };
    setDailyRankBackend(offline);
    await finishDailyRank(ana.deps, DAY, 22);
    await expect(
      chooseDailyRank(ana.deps, DAY, true, "resultado"),
    ).rejects.toThrow();
    expect(ana.player.dailyRank?.[DAY]).toEqual({
      lang: "pt",
      state: "started",
      score: 22,
      choice: "send",
    });
    await ana.sync(clock.now);
    expect(ana.player.dailyRank?.[DAY]).toMatchObject({
      state: "done",
      score: 22,
    });
  });

  it("depois do fechamento paga o prêmio uma vez só", async () => {
    const clock = { now: NOON };
    const server = memoryDailyRank(() => clock.now);
    const ana = device(server, "ana");
    const bia = device(server, "bia");
    await ana.start();
    await bia.start();
    clock.now += 2 * 60_000;
    await ana.finish(25);
    await bia.finish(31);
    // Antes do fechamento, nada.
    expect(await ana.sync(clock.now)).toEqual([]);
    server.close("pt", DAY, ["ana", "bia"]);
    clock.now = closeAt("pt", DAY) + 10 * 60_000;
    const coins = ana.player.coins;
    const fresh = await ana.sync(clock.now);
    expect(fresh).toEqual([
      { date: DAY, result: { rank: 2, size: 2, score: 25, coins: 40 } },
    ]);
    expect(ana.player.coins).toBe(coins + 40);
    expect(await ana.sync(clock.now)).toEqual([]);
    expect(ana.player.coins).toBe(coins + 40);
    expect(tracked).toContainEqual([
      "daily_rank_result_seen",
      { rank: 2, size: 2, coins: 40, no_play: 0 },
    ]);
  });

  it("guarda só as datas mais recentes e a troca de conta apaga o ranking da conta antiga", () => {
    let p: Player = structuredClone(initialPlayer);
    let date = "2026-12-31";
    for (let i = 0; i < 15; i++) {
      p = setDailyRecord(p, date, { lang: "pt", state: "practice" });
      date = dayBefore(date);
    }
    expect(Object.keys(p.dailyRank ?? {})).toHaveLength(10);
    expect(p.dailyRank?.["2026-12-31"]).toBeDefined();
    expect(afterAccountSwitch(p, { tier: "bronze" }).dailyRank).toBeUndefined();
  });
});

const setPlayer = (patch: Partial<Player>) =>
  usePlayer.setState({
    player: {
      ...structuredClone(initialPlayer),
      name: "Gil",
      tutorialDone: true,
      ...patch,
    },
    ready: true,
  });

describe("telas do ranking diário", () => {
  const fake = (extra: Partial<DailyRankBackend> = {}): DailyRankBackend => ({
    uid: async () => "me",
    start: async () => ({ ranked: true }),
    finish: async () => ({ rank: 1, size: 1 }),
    top: async () => [
      { uid: "u1", name: "Lia", avatar: "panda", score: 44 },
      { uid: "me", name: "Gil", avatar: "jogador", score: 38 },
      { uid: "u2", name: "Rui", avatar: "panda", score: 30 },
      { uid: "u3", name: "Téo", avatar: "panda", score: 12 },
    ],
    atLeast: async () => [],
    count: async () => 4,
    result: async () => null,
    ...extra,
  });

  it("o cartão do diário mostra o pódio com os prêmios e a sua posição", async () => {
    setPlayer(
      setDailyRecord(structuredClone(initialPlayer), DAY, {
        lang: "pt",
        state: "done",
        score: 38,
        rank: 3,
        size: 3,
      }),
    );
    setDailyRankBackend(fake());
    render(
      <MemoryRouter>
        <DailyRankCard date={DAY} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("1º lugar: 60 moedas")).toBeTruthy();
    await screen.findByText("Lia");
    expect(screen.getByText("Rui")).toBeTruthy();
    expect(screen.queryByText("Téo")).toBeNull();
    expect(screen.getByText("Você: 2º de 4 · 38 pontos")).toBeTruthy();
    expect(screen.queryByText("Campeões de ontem")).toBeNull();
    expect(tracked).toContainEqual(["daily_rank_view", { source: "diario" }]);
  });

  it("a lista mostra os 10 primeiros, reticências e a sua linha fixa no fim", async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      uid: i === 13 ? "me" : `u${i}`,
      name: `Jogador ${i + 1}`,
      avatar: "panda",
      score: 60 - i,
    }));
    setPlayer(
      setDailyRecord(structuredClone(initialPlayer), DAY, {
        lang: "pt",
        state: "done",
        score: 47,
        rank: 14,
        size: 14,
      }),
    );
    setDailyRankBackend(
      fake({
        top: async (_l, _d, n) => many.slice(0, n),
        count: async () => 14,
      }),
    );
    render(
      <MemoryRouter initialEntries={["/daily?ranking=1"]}>
        <DailyRankCard date={DAY} />
      </MemoryRouter>,
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Ranking do desafio de hoje",
    });
    const rows = [...dialog.querySelectorAll(".daily-rank-list li")];
    expect(rows).toHaveLength(12);
    expect(rows[9].textContent).toContain("Jogador 10");
    expect(rows[10].textContent).toBe("…");
    expect(rows[11].className).toContain("mine");
    expect(rows[11].textContent).toContain("14º");
    expect(rows[11].textContent).toContain("Você");
    expect(screen.queryByText("Jogador 11")).toBeNull();
    // Fecha pelo X (e pelo fundo ou Esc): sem botão Fechar embaixo.
    expect(screen.getAllByRole("button", { name: "Fechar" })).toHaveLength(1);
    expect(dialog.textContent).toContain("14 jogadores");
  });

  it("sem partida hoje, convida a jogar", async () => {
    setPlayer({});
    setDailyRankBackend(fake({ top: async () => [], count: async () => 0 }));
    render(
      <MemoryRouter>
        <DailyRankCard date={DAY} />
      </MemoryRouter>,
    );
    await screen.findByText("Ninguém entrou ainda. Seja o primeiro do dia!");
    expect(
      screen.getByText("Jogue o desafio para entrar no ranking."),
    ).toBeTruthy();
  });

  it("no fim da partida pergunta se envia ao ranking", async () => {
    setPlayer(
      setDailyRecord(structuredClone(initialPlayer), DAY, {
        lang: "pt",
        state: "started",
        score: 27,
      }),
    );
    setDailyRankBackend(fake());
    render(
      <MemoryRouter>
        <DailyRankMatchNote date={DAY} ranked />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Quer pôr seus 27 pontos no ranking de hoje?"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Enviar ao ranking" }),
    ).toBeTruthy();
    screen.getByRole("button", { name: "Agora não" }).click();
    await waitFor(() =>
      expect(
        screen.getByText("Hoje você preferiu não entrar no ranking."),
      ).toBeTruthy(),
    );
  });

  it('o fim da partida diz a posição; o "Jogar de novo" diz que é treino', () => {
    setPlayer(
      setDailyRecord(structuredClone(initialPlayer), DAY, {
        lang: "pt",
        state: "done",
        score: 38,
        rank: 5,
        size: 120,
      }),
    );
    setDailyRankBackend(fake());
    const { rerender } = render(
      <MemoryRouter>
        <DailyRankMatchNote date={DAY} ranked />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Seus 38 pontos: 5º lugar agora, de 120."),
    ).toBeTruthy();
    rerender(
      <MemoryRouter>
        <DailyRankMatchNote date={DAY} ranked={false} />
      </MemoryRouter>,
    );
    expect(
      screen.getByText(
        "Treino: só a primeira partida do dia vale para o ranking.",
      ),
    ).toBeTruthy();
  });

  it("a janela de ontem mostra o lugar e as moedas; sem Play Games, explica", async () => {
    setPlayer({});
    setDailyRankBackend(fake());
    useDailyRank.setState({
      result: { date: DAY, result: { rank: 1, size: 9, score: 50, coins: 60 } },
    });
    render(
      <MemoryRouter>
        <DailyRankResultFlow />
      </MemoryRouter>,
    );
    expect(screen.getByText("Você ficou em 1º de 9!")).toBeTruthy();
    expect(screen.getByText("+60 moedas")).toBeTruthy();
    // Pódio: a arte do troféu com o lugar por cima.
    const art = document.querySelector(".daily-rank-art");
    expect(art?.querySelector("img")?.getAttribute("src")).toBe(PODIUM_ART);
    expect(art?.textContent).toBe("1º");
    cleanup();
    useDailyRank.setState({
      result: {
        date: DAY,
        result: { rank: 2, size: 9, score: 40, coins: 0, noPlay: true },
      },
    });
    render(
      <MemoryRouter>
        <DailyRankResultFlow />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(screen.getByText(/conecta o Play Games/)).toBeTruthy(),
    );
  });
});

describe("dias para o pódio", () => {
  it("cada idioma fecha uma vez por rodada (as horas batem com a Function)", () => {
    const src = readFileSync("functions/index.js", "utf8");
    expect(src).toContain('schedule: "5 3,12 * * *"');
    expect(datesToClose("pt", Date.UTC(2026, 11, 16, 3, 5))).toEqual([
      "2026-12-13",
      "2026-12-14",
      DAY,
    ]);
    expect(closeAt("pt", DAY) - Date.parse(`${DAY}T00:00:00Z`)).toBe(27 * H);
  });
});

describe("falha no começo da partida que vale", () => {
  it("mede uma vez por dia, com o código do erro", () => {
    reportStartFailure("2026-12-01", { code: "functions/unavailable" });
    reportStartFailure("2026-12-01", new Error("de novo"));
    reportStartFailure("2026-12-02", new Error("sem código"));
    const fails = tracked.filter(([n]) => n === "daily_rank_start_failed");
    expect(fails.map(([, p]) => p.reason)).toEqual([
      "functions/unavailable",
      "unknown",
    ]);
  });
});
