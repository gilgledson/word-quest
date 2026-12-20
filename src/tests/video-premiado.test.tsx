import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { today } from "../data/catalog";
import { Shop } from "../features/Shop";
import {
  FAB_MAX_Y,
  FAB_MIN_Y,
  HomeVideo,
  dropSpot,
  fabPoint,
  freeSpot,
  flingSpot,
} from "../features/HomeCards";
import { ResultSheet } from "../features/puzzle/ResultSheet";
import { RewardedButton } from "../components/RewardedButton";
import { opponentById } from "../game/opponents";
import {
  alreadyDoubled,
  creditVideo,
  doubleableCoins,
  mergeRewarded,
  REWARDED,
  videosLeft,
} from "../game/rewarded";
import { mergeCloud, parseCloud, cloudText } from "../game/cloudSave";
import {
  ADS_CONFIG,
  DEV_FLAG_KEY,
  rewardedEnabled,
} from "../services/adsConfig";
import {
  AdUnavailable,
  NOT_LOADED_IN_TIME,
  RETRY_GAP_MS,
  retryRewarded,
  setAdDriver,
  startRewarded,
  useRewarded,
  watchRewarded,
  type AdDriver,
  type AdOutcome,
} from "../services/rewardedAds";
import { initialPlayer, type Player } from "../services/repository";
import { usePlayer } from "../stores/player";
import { useTemasIA } from "../services/temaIA";
import { LeagueHomeCard, refreshLeague, useLeague } from "../features/League";
import { setLeagueBackend, type LeagueBackend } from "../services/league";
import {
  loadPacks,
  resetBillingForTests,
  setBillingDriver,
} from "../services/billing";

vi.mock("../services/repository", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/repository")>();
  return {
    ...mod,
    repository: { load: vi.fn(), save: vi.fn().mockResolvedValue(undefined) },
  };
});
const tracked = vi.hoisted(() => [] as { name: string; params?: object }[]);
vi.mock("../services/telemetry", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../services/telemetry")>();
  return {
    ...mod,
    track: (name: string, params?: object) => tracked.push({ name, params }),
  };
});

const D1 = "2026-11-26";
const D2 = "2026-11-27";
const base = (coins = 0): Player => ({ ...initialPlayer, coins });
const events = (name: string) => tracked.filter((e) => e.name === name);

/** Vídeo de mentira: cada `show` devolve o próximo resultado da fila. */
function fakeDriver(...outcomes: AdOutcome[]): AdDriver & { shows: number } {
  const d = {
    shows: 0,
    setup: async () => true,
    load: async () => true,
    show: async () => {
      d.shows++;
      return outcomes.shift() ?? { earned: true as const };
    },
  };
  return d;
}

const flagOn = () => localStorage.setItem(DEV_FLAG_KEY, "1");

beforeEach(() => {
  tracked.length = 0;
  localStorage.removeItem(DEV_FLAG_KEY);
  setAdDriver(undefined);
  usePlayer.setState({ player: base(0), ready: true });
  // o banner do "Crie seu tema" tomaria o lugar do vídeo na tela inicial
  useTemasIA.setState({ homeVisto: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
/** Desliga pelo build (`VITE_REWARDED_ADS=0`), mesmo com a opção ligada na configuração. */
const flagOff = () => vi.stubEnv("VITE_REWARDED_ADS", "0");

describe("Regra do vídeo premiado", () => {
  it("150 moedas por vídeo e até 5 por dia", () => {
    expect(REWARDED).toEqual({ coins: 150, maxPerDay: 5 });
    let p = base(10);
    for (let i = 0; i < 5; i++) p = creditVideo(p, D1);
    expect(p.coins).toBe(10 + 5 * 150);
    expect(videosLeft(p.rewarded, D1)).toBe(0);
    // O sexto do dia não paga nem conta.
    expect(creditVideo(p, D1)).toBe(p);
  });
  it("o limite volta no dia seguinte", () => {
    let p = base();
    for (let i = 0; i < 5; i++) p = creditVideo(p, D1);
    expect(videosLeft(p.rewarded, D2)).toBe(5);
    p = creditVideo(p, D2);
    expect(p.rewarded).toEqual({ date: D2, count: 1 });
    expect(p.coins).toBe(6 * 150);
  });
  it("moedas inválidas não creditam", () => {
    const p = base(5);
    expect(creditVideo(p, D1, 0)).toBe(p);
    expect(creditVideo(p, D1, -10)).toBe(p);
    expect(creditVideo(p, D1, Number.NaN)).toBe(p);
  });
  it("dobrar as moedas de uma partida vale uma vez só, e conta no limite", () => {
    let p = creditVideo(base(50), D1, 50, "duelo-1");
    expect(p.coins).toBe(100);
    expect(alreadyDoubled(p.rewarded, D1, "duelo-1")).toBe(true);
    expect(creditVideo(p, D1, 50, "duelo-1")).toBe(p);
    p = creditVideo(p, D1);
    expect(p.rewarded).toEqual({ date: D1, count: 2, doubled: ["duelo-1"] });
  });
  it("nuvem: vale o dia mais recente e, no mesmo dia, a maior contagem", () => {
    expect(
      mergeRewarded({ date: D1, count: 4 }, { date: D1, count: 2 }),
    ).toEqual({
      date: D1,
      count: 4,
    });
    expect(
      mergeRewarded({ date: D1, count: 4 }, { date: D2, count: 1 }),
    ).toEqual({
      date: D2,
      count: 1,
    });
    expect(mergeRewarded(undefined, undefined)).toBeUndefined();
    const phone = creditVideo(base(), D1);
    const cloud = parseCloud(
      cloudText(creditVideo(creditVideo(base(), D1), D1)),
    )!;
    expect(cloud.rewarded).toEqual({ date: D1, count: 2 });
    expect(mergeCloud(phone, cloud).rewarded).toEqual({ date: D1, count: 2 });
    expect(
      parseCloud(JSON.stringify({ v: 1, rewarded: { date: "x" } }))?.rewarded,
    ).toBeUndefined();
  });
});

describe("Diagnóstico de vídeo indisponível", () => {
  const events = (name: string) =>
    tracked.filter((t) => t.name === name).map((t) => t.params);
  it("vídeo carregado: rewarded_ready com a tentativa", async () => {
    setAdDriver(fakeDriver());
    await startRewarded();
    expect(useRewarded.getState().ready).toBe(true);
    expect(events("rewarded_ready")).toEqual([{ attempt: 0 }]);
    expect(events("rewarded_unavailable")).toEqual([]);
  });
  it("sem anúncio para mostrar: etapa load com o código do SDK", async () => {
    vi.useFakeTimers();
    try {
      setAdDriver({
        ...fakeDriver(),
        load: () => Promise.reject({ code: 3, message: "No fill." }),
      });
      await startRewarded();
      expect(useRewarded.getState().ready).toBe(false);
      expect(events("rewarded_unavailable")).toEqual([
        { step: "load", code: "3", reason: "No fill.", attempt: 0 },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("consentimento recusado: etapa consent e nenhum vídeo carregado", async () => {
    const d = fakeDriver();
    let loads = 0;
    setAdDriver({
      ...d,
      setup: () =>
        Promise.reject(
          new AdUnavailable("consent", "REQUIRED", "cannot_request_ads"),
        ),
      load: async () => {
        loads++;
        return true;
      },
    });
    await startRewarded();
    expect(loads).toBe(0);
    expect(events("rewarded_unavailable")).toEqual([
      {
        step: "consent",
        code: "REQUIRED",
        reason: "cannot_request_ads",
        attempt: 0,
      },
    ]);
  });
});

describe("Nova tentativa de carregar o vídeo", () => {
  const events = (name: string) =>
    tracked.filter((t) => t.name === name).map((t) => t.params);
  /** Vídeo que falha nas primeiras `fails` cargas (ex.: "Unable to obtain a JavascriptEngine"). */
  function flaky(fails: number) {
    const d = { ...fakeDriver(), loads: 0 };
    d.load = async () => {
      d.loads++;
      if (d.loads <= fails)
        throw { code: 0, message: "Unable to obtain a JavascriptEngine." };
      return true;
    };
    return d;
  }
  const later = () => Date.now() + RETRY_GAP_MS + 1;
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("tela que oferece o vídeo, depois da falha na abertura: carrega de novo", async () => {
    const d = flaky(1);
    setAdDriver(d);
    await startRewarded();
    expect(useRewarded.getState().ready).toBe(false);
    vi.setSystemTime(later());
    await startRewarded();
    await vi.waitFor(() => expect(useRewarded.getState().ready).toBe(true));
    expect(d.loads).toBe(2);
    expect(events("rewarded_ready")).toEqual([{ attempt: 0, from: "screen" }]);
  });

  it("volta ao app (visibilitychange): carrega de novo", async () => {
    const d = flaky(1);
    setAdDriver(d);
    await startRewarded();
    vi.setSystemTime(later());
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(useRewarded.getState().ready).toBe(true));
    expect(events("rewarded_ready")).toEqual([{ attempt: 0, from: "resume" }]);
  });

  it("no máximo uma vez a cada intervalo, sem sobrepor cargas", async () => {
    const d = flaky(5);
    setAdDriver(d);
    await startRewarded();
    // Logo depois da abertura, a tela que abre não pede outra carga.
    expect(retryRewarded("screen")).toBe(false);
    const t = later();
    expect(retryRewarded("screen", t)).toBe(true);
    expect(retryRewarded("resume", t + 1000)).toBe(false);
    await vi.waitFor(() =>
      expect(events("rewarded_unavailable")).toHaveLength(2),
    );
    expect(events("rewarded_unavailable")[1]).toMatchObject({
      code: "0",
      attempt: 0,
      from: "screen",
    });
  });

  it("vídeo que chega depois da carga desistir (mediação): botão aparece na hora", async () => {
    const d = flaky(5);
    let notify: (() => void) | undefined;
    setAdDriver({ ...d, onLoaded: (fn) => void (notify = fn) });
    await startRewarded();
    expect(useRewarded.getState().ready).toBe(false);
    expect(notify).toBeDefined();
    notify!();
    expect(useRewarded.getState().ready).toBe(true);
    expect(events("rewarded_ready")).toEqual([{ attempt: 0, from: "late" }]);
    // Já pronto: um novo aviso não conta de novo.
    notify!();
    expect(events("rewarded_ready")).toHaveLength(1);
  });

  it("aviso de um driver trocado (ou tocando um vídeo) é ignorado", async () => {
    const d = flaky(5);
    let notify: (() => void) | undefined;
    setAdDriver({ ...d, onLoaded: (fn) => void (notify = fn) });
    await startRewarded();
    useRewarded.setState({ busy: true });
    notify!();
    expect(useRewarded.getState().ready).toBe(false);
    setAdDriver(flaky(5));
    notify!();
    expect(useRewarded.getState().ready).toBe(false);
    expect(events("rewarded_ready")).toHaveLength(0);
  });

  /** Mediação que não deixa o vídeo pronto nas primeiras `fails` esperas de 30 s. */
  function slow(fails: number) {
    const d = { ...fakeDriver(), loads: 0 };
    d.load = async () => {
      d.loads++;
      if (d.loads <= fails)
        throw new AdUnavailable("load", "mediation", NOT_LOADED_IN_TIME);
      return true;
    };
    return d;
  }

  it("espera que estoura várias vezes: um só not_loaded_in_time por espera", async () => {
    const d = slow(3);
    setAdDriver(d);
    const t0 = Date.now();
    await startRewarded();
    for (let i = 0; i < 3; i++) await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(useRewarded.getState().ready).toBe(true));
    expect(d.loads).toBe(4);
    expect(events("rewarded_unavailable")).toEqual([
      {
        step: "load",
        code: "mediation",
        reason: NOT_LOADED_IN_TIME,
        attempt: 0,
      },
    ]);
    const ready = events("rewarded_ready")[0] as Record<string, unknown>;
    expect(ready).toMatchObject({ attempt: 3, waits: 3 });
    expect(ready.wait_s).toBe(Math.round((Date.now() - t0) / 1000));
  });

  it("vídeo que chega tarde fecha a espera; a próxima conta de novo", async () => {
    const d = slow(9);
    let notify: (() => void) | undefined;
    setAdDriver({ ...d, onLoaded: (fn) => void (notify = fn) });
    await startRewarded();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(events("rewarded_unavailable")).toHaveLength(1);
    notify!();
    expect(events("rewarded_ready")).toEqual([
      { attempt: 0, from: "late", waits: 2, wait_s: 60 },
    ]);
    // Depois de tocar o vídeo, outra espera começa e volta a contar.
    useRewarded.setState({ ready: false });
    vi.setSystemTime(later());
    expect(retryRewarded("screen")).toBe(true);
    await vi.waitFor(() =>
      expect(events("rewarded_unavailable")).toHaveLength(2),
    );
  });

  it("outros erros continuam contando a cada tentativa", async () => {
    setAdDriver(flaky(5));
    await startRewarded();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(events("rewarded_unavailable")).toHaveLength(2);
  });

  it("com vídeo pronto ou sem o SDK iniciado, não tenta", async () => {
    const ok = flaky(0);
    setAdDriver(ok);
    await startRewarded();
    expect(retryRewarded("resume", later())).toBe(false);
    expect(ok.loads).toBe(1);

    const d = flaky(0);
    setAdDriver({
      ...d,
      setup: () =>
        Promise.reject(
          new AdUnavailable("consent", "REQUIRED", "cannot_request_ads"),
        ),
    });
    await startRewarded();
    expect(retryRewarded("resume", later())).toBe(false);
    expect(d.loads).toBe(0);
  });
});

describe("Opção e crédito", () => {
  it("ligado na versão publicada (conta AdMob aprovada e app verificado)", () => {
    expect(ADS_CONFIG.enabled).toBe(true);
    expect(rewardedEnabled()).toBe(true);
  });
  it("desligado pelo build: não carrega nem paga", async () => {
    flagOff();
    expect(rewardedEnabled()).toBe(false);
    const d = fakeDriver();
    setAdDriver(d);
    await startRewarded();
    expect(useRewarded.getState().ready).toBe(false);
    expect((await watchRewarded("shop", 30)).earned).toBe(false);
    expect(d.shows).toBe(0);
    expect(usePlayer.getState().player.coins).toBe(0);
  });
  it("credita só na recompensa, com os eventos de medição", async () => {
    flagOn();
    setAdDriver(fakeDriver({ earned: true }));
    await startRewarded();
    expect(useRewarded.getState().ready).toBe(true);
    const o = await watchRewarded("shop", 30);
    expect(o.earned).toBe(true);
    expect(usePlayer.getState().player.coins).toBe(30);
    expect(usePlayer.getState().player.rewarded).toEqual({
      date: today(),
      count: 1,
    });
    expect(events("rewarded_started")[0].params).toEqual({ place: "shop" });
    expect(events("rewarded_earned")[0].params).toEqual({
      place: "shop",
      coins: 30,
    });
  });
  it("vídeo fechado antes do fim não paga nem gasta o limite", async () => {
    flagOn();
    setAdDriver(fakeDriver({ earned: false, reason: "closed_early" }));
    await startRewarded();
    const o = await watchRewarded("shop_short", 30);
    expect(o).toEqual({ earned: false, reason: "closed_early" });
    expect(usePlayer.getState().player.coins).toBe(0);
    expect(usePlayer.getState().player.rewarded).toBeUndefined();
    expect(events("rewarded_earned")).toHaveLength(0);
    expect(events("rewarded_failed")[0].params).toEqual({
      place: "shop_short",
      reason: "closed_early",
    });
  });
  it("com o limite do dia alcançado não toca vídeo", async () => {
    flagOn();
    const d = fakeDriver();
    setAdDriver(d);
    await startRewarded();
    usePlayer.setState({
      player: { ...base(0), rewarded: { date: today(), count: 5 } },
    });
    expect(await watchRewarded("shop", 30)).toEqual({
      earned: false,
      reason: "limit",
    });
    expect(d.shows).toBe(0);
  });
  it("sem vídeo carregado, o pedido falha sem tocar nada", async () => {
    flagOn();
    setAdDriver({ ...fakeDriver(), load: async () => false });
    await startRewarded();
    expect(await watchRewarded("shop", 30)).toEqual({
      earned: false,
      reason: "not_ready",
    });
  });
});

const renderShop = () =>
  render(
    <MemoryRouter>
      <Shop />
    </MemoryRouter>,
  );

describe("Botões na loja", () => {
  it("opção desligada: nenhum botão de vídeo", async () => {
    flagOff();
    setAdDriver(fakeDriver());
    renderShop();
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /vídeo/i })).toBeNull();
  });
  it("com moedas para tudo: card 'Moedas grátis' (place shop)", async () => {
    flagOn();
    setAdDriver(fakeDriver());
    usePlayer.setState({ player: base(100) });
    renderShop();
    await screen.findByRole("button", { name: /Assistir vídeo: \+150/ });
    expect(
      screen.getByRole("heading", { name: "Moedas grátis" }),
    ).toBeVisible();
    expect(screen.getByText(/restam 5 hoje/)).toBeInTheDocument();
    expect(events("rewarded_offer_shown")[0].params).toEqual({ place: "shop" });
  });
  it("sem moedas para um item: o card vira o atalho 'Sem moedas?' e assistir credita", async () => {
    flagOn();
    setAdDriver(fakeDriver({ earned: true }));
    renderShop();
    const watch = await screen.findByRole("button", {
      name: /Assistir vídeo: \+150/,
    });
    expect(screen.getByRole("heading", { name: "Sem moedas?" })).toBeVisible();
    // Um botão só (nada de linha a mais em cada item).
    expect(screen.getAllByRole("button", { name: /vídeo/i })).toHaveLength(1);
    expect(events("rewarded_offer_shown")[0].params).toEqual({
      place: "shop_short",
    });
    await act(async () => {
      fireEvent.click(watch);
    });
    await waitFor(() => expect(usePlayer.getState().player.coins).toBe(150));
    expect(events("rewarded_earned")[0].params).toEqual({
      place: "shop_short",
      coins: 150,
    });
    expect(screen.getByText(/\+150 moedas! Obrigado/)).toBeInTheDocument();
    expect(await screen.findByText(/restam 4 hoje/)).toBeInTheDocument();
  });
  it("some quando o limite do dia acaba", async () => {
    flagOn();
    setAdDriver(fakeDriver());
    usePlayer.setState({
      player: { ...base(0), rewarded: { date: today(), count: 5 } },
    });
    renderShop();
    await act(async () => {});
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /vídeo/i })).toBeNull();
  });
});

/** Tela inicial de mentira: a área vai até 600 e o banner tem `bannerBottom` de altura. */
const realRect = HTMLElement.prototype.getBoundingClientRect;
function fakeLayout(bannerBottom: number) {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const banner = this.classList.contains("home-video-card");
    return {
      ...realRect.call(this),
      top: 0,
      bottom: banner ? bannerBottom : 600,
      height: banner ? bannerBottom : 600,
    };
  };
}
const realLayout = () => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
};

// Desde 14/12/2026 o lugar do banner é do aviso do duelo por turnos (DuelHome.tsx): o vídeo fica
// só no botão flutuante. Os testes ficam para quando o banner do vídeo voltar.
describe.skip("Banner do vídeo na tela inicial (quando cabe)", () => {
  afterEach(realLayout);
  const renderHome = () =>
    render(
      <MemoryRouter>
        <main>
          <HomeVideo />
        </main>
      </MemoryRouter>,
    );
  it("cabe abaixo do card do mundo: banner com 'Assistir', sem botão flutuante", async () => {
    fakeLayout(560);
    flagOn();
    setAdDriver(fakeDriver({ earned: true }));
    const { container } = renderHome();
    const watch = await screen.findByRole("button", {
      name: /Assistir vídeo: \+150/,
    });
    expect(watch).toHaveTextContent("Assistir");
    expect(container.querySelector(".home-video-card.measuring")).toBeNull();
    expect(container.querySelector(".home-video-fab")).toBeNull();
    expect(events("rewarded_offer_shown")).toHaveLength(1);
    await act(async () => {
      fireEvent.click(watch);
    });
    await waitFor(() => expect(usePlayer.getState().player.coins).toBe(150));
    expect(await screen.findByRole("status")).toHaveTextContent("+150 moedas!");
  });
  it("enquanto o vídeo carrega, o banner aparece em shimmer no lugar dele", async () => {
    fakeLayout(560);
    flagOn();
    let loaded!: (ok: boolean) => void;
    setAdDriver({
      ...fakeDriver(),
      load: () => new Promise<boolean>((r) => (loaded = r)),
    });
    const { container } = renderHome();
    const card = await waitFor(() => {
      const el = container.querySelector(".home-video-card.video-loading");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(card).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("button", { name: /Assistir vídeo/ })).toBeNull();
    // Sem o botão flutuante enquanto carrega.
    expect(container.querySelector(".home-video-fab")).toBeNull();
    await act(async () => loaded(true));
    expect(
      await screen.findByRole("button", { name: /Assistir vídeo: \+150/ }),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".home-video-card.video-loading"),
    ).toBeNull();
  });
  it("liga e vídeo aparecem juntos: a liga que chega antes espera o vídeo", async () => {
    fakeLayout(560);
    flagOn();
    let loaded!: (ok: boolean) => void;
    setAdDriver({
      ...fakeDriver(),
      load: () => new Promise<boolean>((r) => (loaded = r)),
    });
    usePlayer.setState({
      player: { ...base(0), tutorialDone: true, leagueTier: "prata" },
      ready: true,
    });
    setLeagueBackend({
      uid: async () => "me",
      join: async () => null,
      send: async () => {},
      group: async () => [],
      state: async () => ({ tier: "prata" }),
      sendProfile: async () => {},
      profile: async () => null,
    } as unknown as LeagueBackend);
    try {
      const { container } = render(
        <MemoryRouter>
          <main>
            <LeagueHomeCard />
            <HomeVideo />
          </main>
        </MemoryRouter>,
      );
      const league = screen.getByRole("region", { name: "Liga Prata" });
      expect(league).toHaveAttribute("aria-busy", "true");
      // A liga chega; o vídeo ainda não: os dois continuam em shimmer.
      await act(async () => {
        await refreshLeague();
      });
      expect(league).toHaveAttribute("aria-busy", "true");
      expect(
        container.querySelector(".home-video-card.video-loading"),
      ).not.toBeNull();
      // O vídeo chega: os dois aparecem juntos.
      await act(async () => loaded(true));
      expect(league).not.toHaveAttribute("aria-busy");
      expect(
        await screen.findByRole("button", { name: /Assistir vídeo: \+150/ }),
      ).toBeInTheDocument();
    } finally {
      setLeagueBackend(undefined);
      useLeague.setState({ status: "idle", entries: [], me: undefined });
    }
  });
  it("se o vídeo não vem, o shimmer some (sem banner vazio)", async () => {
    fakeLayout(560);
    flagOn();
    setAdDriver({ ...fakeDriver(), load: async () => false });
    const { container } = renderHome();
    await waitFor(() =>
      expect(container.querySelector(".home-video-card")).toBeNull(),
    );
  });
  it("oferta de início no ar: ela fica com o banner e o vídeo vai para o botão flutuante", async () => {
    fakeLayout(560);
    flagOn();
    setAdDriver(fakeDriver());
    resetBillingForTests();
    setBillingDriver({
      products: async (ids) => ids.map((id) => ({ id, price: "R$ 4,99" })),
      buy: async () => undefined,
      pending: async () => [],
      consume: async () => {},
      verify: async () => undefined,
    });
    await loadPacks();
    usePlayer.setState({
      player: { ...base(0), firstDay: "2026-01-01" },
      ready: true,
    });
    try {
      const { container } = renderHome();
      expect(
        await screen.findByRole("region", { name: "Oferta de início" }),
      ).toBeTruthy();
      await screen.findByRole("button", { name: /Assistir vídeo: \+150/ });
      expect(container.querySelector(".home-video-fab")).not.toBeNull();
      expect(
        screen.queryByRole("region", { name: "Ganhe moedas grátis" }),
      ).toBeNull();
    } finally {
      setBillingDriver(undefined);
    }
  });
  it("não cabe: o banner fica escondido e o vídeo vira o botão flutuante", async () => {
    fakeLayout(640);
    flagOn();
    setAdDriver(fakeDriver());
    const { container } = renderHome();
    await screen.findByRole("button", { name: /Assistir vídeo: \+150/ });
    expect(
      container.querySelector(".home-video-card.measuring"),
    ).not.toBeNull();
    expect(container.querySelector(".home-video-fab")).not.toBeNull();
    expect(events("rewarded_offer_shown")).toHaveLength(1);
  });
});

describe("Botão flutuante do vídeo na tela inicial", () => {
  beforeEach(() => fakeLayout(640));
  afterEach(realLayout);
  const renderButton = () =>
    render(
      <MemoryRouter>
        <main>
          <HomeVideo />
        </main>
      </MemoryRouter>,
    );
  it("sem vídeo carregado, não aparece", async () => {
    flagOff();
    setAdDriver(fakeDriver());
    const { container } = renderButton();
    await act(async () => {});
    expect(container.querySelector(".home-video-fab")).toBeNull();
  });
  it("com vídeo pronto: '+150' credita (place home) e o balão avisa", async () => {
    flagOn();
    setAdDriver(fakeDriver({ earned: true }));
    renderButton();
    const watch = await screen.findByRole("button", {
      name: /Assistir vídeo: \+150/,
    });
    expect(watch).toHaveTextContent("+150");
    expect(events("rewarded_offer_shown")[0].params).toEqual({ place: "home" });
    await act(async () => {
      fireEvent.click(watch);
    });
    await waitFor(() => expect(usePlayer.getState().player.coins).toBe(150));
    expect(events("rewarded_earned")[0].params).toEqual({
      place: "home",
      coins: 150,
    });
    expect(await screen.findByRole("status")).toHaveTextContent("+150 moedas!");
  });
  it("solto em qualquer ponto, gruda na borda mais perto, longe do topo e da barra", () => {
    expect(dropSpot(50, 400, 360, 800)).toEqual({ side: "left", y: 0.5 });
    expect(dropSpot(300, 200, 360, 800)).toEqual({ side: "right", y: 0.25 });
    expect(dropSpot(300, 5, 360, 800).y).toBe(FAB_MIN_Y);
    expect(dropSpot(10, 790, 360, 800).y).toBe(FAB_MAX_Y);
  });
  it("jogado com embalo, vai para o lado do peteleco", () => {
    // Solto do lado direito, mas jogado rápido para a esquerda: para na esquerda.
    expect(flingSpot({ x: 250, y: 400 }, { x: -1500, y: 0 }, 360, 800)).toEqual(
      { side: "left", y: 0.5 },
    );
    // Sem embalo, vale o ponto da soltura.
    expect(flingSpot({ x: 250, y: 400 }, { x: 0, y: 0 }, 360, 800).side).toBe(
      "right",
    );
  });
  it("posição na tela: colado na borda escolhida, com o meio na altura guardada", () => {
    const size = { w: 56, h: 56 };
    expect(
      fabPoint({ side: "right", y: 0.5 }, size, { w: 360, h: 800 }),
    ).toEqual({ x: 300, y: 372 });
    expect(
      fabPoint({ side: "left", y: 0.25 }, size, { w: 360, h: 800 }),
    ).toEqual({ x: 4, y: 172 });
    // Tela larga: fica na coluna do app (680 px no meio), não na borda da janela.
    expect(
      fabPoint({ side: "left", y: 0.5 }, size, { w: 1080, h: 800 }).x,
    ).toBe(204);
  });
  it("abre no lugar guardado no aparelho, e o toque continua abrindo o vídeo", async () => {
    localStorage.setItem(
      "wq-video-fab",
      JSON.stringify({ side: "left", y: 0.3 }),
    );
    flagOn();
    setAdDriver(fakeDriver({ earned: true }));
    const { container } = renderButton();
    const watch = await screen.findByRole("button", {
      name: /Assistir vídeo: \+150/,
    });
    const fab = container.querySelector<HTMLElement>(".home-video-fab")!;
    expect(fab).toHaveClass("left");
    await act(async () => {
      fireEvent.click(watch);
    });
    await waitFor(() => expect(events("rewarded_started")).toHaveLength(1));
    localStorage.clear();
  });
  it("some quando o limite do dia acaba", async () => {
    flagOn();
    setAdDriver(fakeDriver());
    usePlayer.setState({
      player: { ...base(0), rewarded: { date: today(), count: 5 } },
    });
    renderButton();
    await act(async () => {});
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /vídeo/i })).toBeNull();
  });
});

describe("Quanto o fim do duelo pode dobrar", () => {
  const base = {
    result: "win" as const,
    daily: false,
    online: false,
    unpaid: true,
    tutorial: false,
  };
  it("Aventura e Casual: o que o duelo pagou (vitória 30, empate 15)", () => {
    expect(doubleableCoins(base)).toBe(30);
    expect(doubleableCoins({ ...base, result: "draw" })).toBe(15);
  });
  it("duelo ao vivo (pessoa ou rival da busca) também dobra", () => {
    expect(doubleableCoins({ ...base, online: true })).toBe(30);
    expect(doubleableCoins({ ...base, online: true, result: "draw" })).toBe(15);
  });
  it("derrota não oferece vídeo (não pagou, ou tirou moedas)", () => {
    expect(doubleableCoins({ ...base, result: "loss" })).toBe(0);
    expect(doubleableCoins({ ...base, online: true, result: "loss" })).toBe(0);
  });
  it("Diário: só a vitória do dia", () => {
    expect(doubleableCoins({ ...base, daily: true })).toBe(40);
    expect(doubleableCoins({ ...base, daily: true, result: "draw" })).toBe(0);
  });
  it("partida já paga (reaberta ou revanche) e tutorial ficam sem oferta", () => {
    expect(doubleableCoins({ ...base, unpaid: false })).toBe(0);
    expect(doubleableCoins({ ...base, tutorial: true })).toBe(0);
  });
});

describe("Fim do duelo", () => {
  const sheet = (doubleCoins: number) => (
    <MemoryRouter>
      <ResultSheet
        result="win"
        playerName="Eu"
        playerFace={{ id: "jogador" }}
        rival={opponentById("sabi")!}
        mood="sad"
        moodKey={0}
        scores={{ p: 20, ai: 10 }}
        coins={50}
        stars={2}
        daily={false}
        casual={false}
        online={false}
        backTo="/"
        enabled={false}
        onNext={() => {}}
        onReplay={() => {}}
        doubleCoins={doubleCoins}
        doubleKey="duelo-x"
      />
    </MemoryRouter>
  );
  it("dobra as moedas uma vez e o botão some", async () => {
    flagOn();
    setAdDriver(fakeDriver({ earned: true }));
    await act(async () => {
      await startRewarded();
    });
    render(sheet(50));
    const btn = await screen.findByRole("button", { name: /dobrar as moedas/ });
    await act(async () => {
      fireEvent.click(btn);
    });
    await waitFor(() => expect(usePlayer.getState().player.coins).toBe(50));
    expect(events("rewarded_earned")[0].params).toEqual({
      place: "duel_end",
      coins: 50,
    });
    expect(
      screen.queryByRole("button", { name: /dobrar as moedas/ }),
    ).toBeNull();
  });
  it("vídeo ainda carregando: mostra 'Carregando vídeo…' e vira o botão quando chega", async () => {
    flagOn();
    let arrive!: (ok: boolean) => void;
    setAdDriver({
      setup: async () => true,
      load: () => new Promise<boolean>((r) => (arrive = r)),
      show: async () => ({ earned: true as const }),
    });
    void startRewarded();
    await waitFor(() => expect(arrive).toBeDefined());
    render(sheet(50));
    const coming = screen.getByRole("button", { name: "Carregando vídeo…" });
    expect(coming).toBeDisabled();
    expect(events("rewarded_wait_shown")[0].params).toEqual({
      place: "duel_end",
    });
    await act(async () => arrive(true));
    expect(
      await screen.findByRole("button", { name: /dobrar as moedas/ }),
    ).toBeEnabled();
    expect(screen.queryByText("Carregando vídeo…")).toBeNull();
    expect(events("rewarded_wait_ready")[0].params).toMatchObject({
      place: "duel_end",
    });
    expect(events("rewarded_offer_shown")).toHaveLength(1);
  });
  it("SDK que falhou ao iniciar: nada de 'Carregando vídeo…'", async () => {
    flagOn();
    setAdDriver({
      setup: async () => false,
      load: async () => true,
      show: async () => ({ earned: true as const }),
    });
    await act(async () => {
      await startRewarded();
    });
    render(sheet(50));
    expect(screen.queryByText("Carregando vídeo…")).toBeNull();
    expect(screen.queryByRole("button", { name: /dobrar/i })).toBeNull();
  });
  it("o vídeo não chega no tempo da espera: o 'Carregando vídeo…' some", async () => {
    flagOn();
    setAdDriver({
      setup: async () => true,
      load: () => new Promise<boolean>(() => {}),
      show: async () => ({ earned: true as const }),
    });
    void startRewarded();
    render(
      <RewardedButton
        place="duel_end"
        coins={50}
        doubleKey="duelo-y"
        label="Dobrar"
        waitMs={60}
      />,
    );
    expect(screen.getByText("Carregando vídeo…")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("Carregando vídeo…")).toBeNull(),
    );
    expect(events("rewarded_wait_timeout")[0].params).toEqual({
      place: "duel_end",
    });
  });
  it("sem moedas a dobrar (partida reaberta, tutorial), sem botão", async () => {
    flagOn();
    setAdDriver(fakeDriver());
    await act(async () => {
      await startRewarded();
    });
    render(sheet(0));
    expect(screen.queryByRole("button", { name: /dobrar/i })).toBeNull();
  });
});

describe("Botão flutuante do vídeo não cobre os botões da tela", () => {
  const size = { w: 60, h: 60 };
  const screen = { w: 360, h: 800 };
  // "Continuar aventura" embaixo, à direita, onde fica o lugar padrão (y 0,78 → 594–654 px).
  const cta = { left: 110, top: 600, right: 340, bottom: 650 };
  it("sem nada embaixo, fica onde foi posto", () => {
    expect(freeSpot({ side: "right", y: 0.78 }, size, screen, [])).toEqual({
      side: "right",
      y: 0.78,
    });
  });
  it("em cima de um botão, escorrega no mesmo lado até o espaço livre mais perto", () => {
    const s = freeSpot({ side: "right", y: 0.78 }, size, screen, [cta]);
    expect(s.side).toBe("right");
    const top = s.y * 800 - 30;
    expect(top + 60 <= 600 - 6 || top >= 650 + 6).toBe(true);
    expect(s.y).toBeGreaterThanOrEqual(0.14);
    expect(s.y).toBeLessThanOrEqual(0.8);
  });
  it("sem lugar livre no lado, vai para o outro", () => {
    const wall = { left: 200, top: 0, right: 360, bottom: 800 };
    expect(
      freeSpot({ side: "right", y: 0.78 }, size, screen, [wall]).side,
    ).toBe("left");
  });
  it("sem lugar livre nenhum, fica onde estava", () => {
    const all = { left: 0, top: 0, right: 360, bottom: 800 };
    expect(freeSpot({ side: "right", y: 0.5 }, size, screen, [all])).toEqual({
      side: "right",
      y: 0.5,
    });
  });
});
