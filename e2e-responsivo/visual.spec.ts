import { expect, test, VETERANO, type Alvo, type Jogo } from "./apoio/jogo";
import {
  abrirFase,
  conferirGuia,
  conferirResultado,
  jogarAteOFim,
  tocarLetraGuiada,
} from "./apoio/partida";
import { irPara, TELAS } from "./apoio/telas";
import {
  MEDIAS,
  nome,
  QUADRO_PLAYGAMA,
  RESOLUCOES,
  type Tamanho,
} from "./apoio/tamanhos";

/**
 * Compara o jogo com as imagens de e2e-responsivo/referencias. As letras mudam de desenho entre
 * sistemas: só roda no contêiner Linux do Playwright (npm run test:visual), o mesmo do CI.
 */
test.skip(
  process.platform !== "linux",
  "comparação visual só no contêiner Linux: npm run test:visual",
);

const de = (...nomes: string[]) =>
  [...RESOLUCOES, ...MEDIAS, QUADRO_PLAYGAMA].filter((t) =>
    nomes.includes(nome(t)),
  );

async function comparar(jogo: Jogo, tela: string) {
  await jogo.assentar();
  // No portal, só o quadro do jogo: a moldura da página de teste não interessa.
  const alvo = jogo.alvo === "web" ? jogo.page : jogo.page.locator("#jogo");
  await expect(alvo).toHaveScreenshot(
    `${tela}-${jogo.alvo}-${nome(jogo.tamanho)}.png`,
  );
}

const PARTIDA: [Alvo, Tamanho[]][] = [
  ["playgama", [...RESOLUCOES, ...MEDIAS, QUADRO_PLAYGAMA]],
  // O mesmo layout: um tamanho em pé e um deitado provam que o pacote não saiu diferente.
  ["web", de("360x800", "1366x768")],
  ["gamepix", de("360x800", "800x450")],
  ["crazygames", de("360x800", "800x450")],
];
for (const [alvo, tamanhos] of PARTIDA)
  for (const t of tamanhos)
    test(`partida ${alvo} ${nome(t)}`, async ({ abrir }) => {
      const jogo = await abrir(alvo, t);
      await abrirFase(jogo);
      await comparar(jogo, "partida");
    });

for (const tela of TELAS)
  for (const t of tela === "inicio"
    ? [...RESOLUCOES, QUADRO_PLAYGAMA]
    : de("320x568", "390x844", "585x344", "1024x768"))
    test(`${tela} ${nome(t)}`, async ({ abrir }) => {
      const jogo = await irPara(abrir, "playgama", t, tela);
      await comparar(jogo, tela);
    });

for (const t of de(
  "320x568",
  "390x844",
  "585x344",
  "1280x720",
  "760x570",
  "600x700",
)) {
  test(`tutorial ${nome(t)}`, async ({ abrir }) => {
    const jogo = await abrir("playgama", t, null);
    await conferirGuia(jogo, "início");
    // O Pular só aparece depois de um tempo: a foto é sempre com ele.
    await expect(jogo.$(".coach-skip")).toBeVisible({ timeout: 15_000 });
    await comparar(jogo, "tutorial-inicio");
    await tocarLetraGuiada(jogo);
    await conferirGuia(jogo, "letra");
    await comparar(jogo, "tutorial-letra");
  });

  test(`resultado ${nome(t)}`, async ({ abrir }) => {
    test.setTimeout(90_000);
    // A fase 1 sem o tutorial: o mesmo sorteio e as mesmas jogadas dão sempre o mesmo placar.
    const jogo = await abrir("playgama", t, { ...VETERANO, stars: {} });
    // Sem fase vencida nem partida começada, o jogo abre direto na fase 1.
    await expect(jogo.$(".board .cell").first()).toBeVisible();
    await jogarAteOFim(jogo);
    await conferirResultado(jogo);
    await comparar(jogo, "resultado");
  });
}
