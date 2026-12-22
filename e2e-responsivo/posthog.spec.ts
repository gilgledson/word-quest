/**
 * PostHog nos pacotes prontos, com a rede do PostHog simulada (nada sai da máquina). Só roda com
 * pacotes gerados com o PostHog ligado e um token de teste (docs/posthog/testes.md):
 *
 *   POSTHOG_E2E=1 npx playwright test -c playwright.responsivo.config.ts posthog
 *
 * Confere: tutorial e primeira partida mandam o funil uma vez, com plataforma e categoria de
 * layout certas, inclusive dentro do iframe do portal; nada de evento automático nem script de
 * fora; os portais fechados (Playgama, GamePix) não falam com o PostHog nem configurados.
 */
import { gunzipSync } from "node:zlib";
import { expect, test, type Jogo } from "./apoio/jogo";
import {
  guia,
  jogarAteOFim,
  resultado,
  tocarLetraGuiada,
} from "./apoio/partida";
import { nome, type Tamanho } from "./apoio/tamanhos";
import { layoutCategory } from "../src/services/analytics/layout";

test.skip(
  process.env.POSTHOG_E2E !== "1",
  "precisa dos pacotes com o PostHog ligado (docs/posthog/testes.md)",
);

interface Evento {
  event: string;
  properties: Record<string, unknown>;
}

/** Eventos enviados nos pedidos `/e/` (gzip, base64 ou JSON, conforme o SDK escolher). */
function eventos(j: Jogo): Evento[] {
  const out: Evento[] = [];
  for (const p of j.posthog) {
    if (!/\/e\/|\/i\/v0\/e/.test(p.url) || !p.corpo) continue;
    let texto: string;
    // gzip pelos dois primeiros bytes (o SDK nem sempre põe `compression` na URL).
    const gzip = p.corpo[0] === 0x1f && p.corpo[1] === 0x8b;
    if (gzip) texto = gunzipSync(p.corpo).toString();
    else {
      texto = p.corpo.toString();
      if (texto.startsWith("data="))
        texto = Buffer.from(
          decodeURIComponent(texto.slice(5)),
          "base64",
        ).toString();
    }
    const dados = JSON.parse(texto) as Evento | Evento[] | { batch: Evento[] };
    out.push(
      ...(Array.isArray(dados)
        ? dados
        : "batch" in dados
          ? dados.batch
          : [dados]),
    );
  }
  return out;
}

/** Espera o SDK mandar os eventos (lote a cada poucos segundos). */
async function esperarEvento(j: Jogo, nomeEvento: string) {
  await expect
    .poll(() => eventos(j).some((e) => e.event === nomeEvento), {
      timeout: 15_000,
    })
    .toBe(true);
}

const t = (w: number, h: number, entrada: "toque" | "mouse"): Tamanho =>
  ({ w, h, entrada }) as Tamanho;

const FUNIL = [
  "app_ready",
  "level_start",
  "tutorial_clue_viewed",
  "tutorial_letter",
  "tutorial_word_done",
  "first_move",
  "first_word",
  "first_rival_turn",
  "first_duel_end",
];
const UMA_VEZ = [
  "app_ready",
  "tutorial_clue_viewed",
  "tutorial_letter",
  "tutorial_word_done",
  "first_move",
  "first_word",
  "first_duel_end",
];

for (const [alvo, tamanho, plataforma] of [
  ["web", t(360, 800, "toque"), "web"],
  ["crazygames", t(800, 450, "mouse"), "crazygames"],
] as const)
  test(`${alvo} ${nome(tamanho)}: funil do tutorial e da 1ª partida, uma vez cada`, async ({
    abrir,
  }) => {
    test.setTimeout(150_000);
    const jogo = await abrir(alvo, tamanho, null);
    await expect(guia(jogo)).toBeVisible();
    await jogo.$(".coach-go").click();
    while (await jogo.$('.coach[data-step="word"]').count())
      await tocarLetraGuiada(jogo);
    await jogo.$(".confirm-button").click();
    await jogarAteOFim(jogo);
    await expect(resultado(jogo)).toBeVisible();
    await esperarEvento(jogo, "first_duel_end");

    const todos = eventos(jogo);
    const nomes = todos.map((e) => e.event);
    for (const n of FUNIL) expect(nomes, n).toContain(n);
    for (const n of UMA_VEZ)
      expect(
        nomes.filter((x) => x === n),
        `${n} uma vez`,
      ).toHaveLength(1);
    // Nada automático do SDK; um erro técnico durante o fluxo aparece com a mensagem.
    const excecoes = todos
      .filter((e) => e.event === "$exception")
      .map((e) => JSON.stringify(e.properties.$exception_list).slice(0, 400));
    expect(excecoes, "erros técnicos durante o fluxo").toEqual([]);
    expect(nomes.filter((n) => n.startsWith("$") && n !== "$identify")).toEqual(
      [],
    );
    const inicio = todos.find((e) => e.event === "level_start")!.properties;
    expect(inicio).toMatchObject({
      tutorial: true,
      level_number: 1,
      platform: plataforma,
      layout_category: layoutCategory(tamanho.w, tamanho.h),
      build_version: expect.any(String),
    });
    // Só o host EU; a configuração é JSON, nunca um script.
    for (const p of jogo.posthog) {
      expect(new URL(p.url).hostname).toMatch(
        /^eu(-assets)?\.i\.posthog\.com$/,
      );
      expect(new URL(p.url).pathname).not.toMatch(/\.js$/);
    }
    // URL sem caminho (código de sala, partida).
    for (const e of todos) {
      const url = e.properties.$current_url;
      if (typeof url === "string") expect(new URL(url).pathname).toBe("/");
    }
  });

for (const [alvo, tamanho] of [
  ["playgama", t(585, 344, "mouse")],
  ["gamepix", t(360, 800, "toque")],
] as const)
  test(`${alvo} ${nome(tamanho)}: portal fechado não fala com o PostHog`, async ({
    abrir,
  }) => {
    test.setTimeout(150_000);
    const jogo = await abrir(alvo, tamanho, null);
    await expect(guia(jogo)).toBeVisible();
    await jogo.$(".coach-go").click();
    while (await jogo.$('.coach[data-step="word"]').count())
      await tocarLetraGuiada(jogo);
    await jogo.$(".confirm-button").click();
    await jogarAteOFim(jogo);
    await expect(resultado(jogo)).toBeVisible();
    await jogo.page.waitForTimeout(4000);
    expect(jogo.posthog).toEqual([]);
  });

/** As resoluções mínimas da especificação: a categoria de layout sai do tamanho real do jogo. */
const MINIMAS = [
  t(320, 568, "toque"),
  t(360, 800, "toque"),
  t(390, 844, "toque"),
  t(585, 344, "mouse"),
  t(640, 360, "toque"),
  t(640, 480, "mouse"),
  t(600, 700, "mouse"),
  t(700, 440, "mouse"),
  t(760, 570, "mouse"),
  t(768, 1024, "toque"),
  t(960, 540, "mouse"),
  t(1280, 720, "mouse"),
  t(1920, 1080, "mouse"),
];
for (const tamanho of MINIMAS)
  test(`crazygames ${nome(tamanho)}: categoria de layout pelo iframe do jogo`, async ({
    abrir,
  }) => {
    const jogo = await abrir("crazygames", tamanho);
    await esperarEvento(jogo, "app_ready");
    const pronto = eventos(jogo).find((e) => e.event === "app_ready")!;
    expect(pronto.properties).toMatchObject({
      platform: "crazygames",
      layout_category: layoutCategory(tamanho.w, tamanho.h),
      viewport_width: Math.floor(tamanho.w / 10) * 10,
      viewport_height: Math.floor(tamanho.h / 10) * 10,
    });
  });
