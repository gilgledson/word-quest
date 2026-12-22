import { expect, test } from "./apoio/jogo";
import { conferirPartida } from "./apoio/medidas";
import {
  conferirGuia,
  conferirResultado,
  guia,
  jogarAteOFim,
  resultado,
  tocarLetraGuiada,
} from "./apoio/partida";
import {
  MEDIAS,
  nome,
  QUADRO_PLAYGAMA,
  RESOLUCOES,
  type Tamanho,
} from "./apoio/tamanhos";
import type { Alvo } from "./apoio/jogo";

const de = (...nomes: string[]) =>
  RESOLUCOES.filter((t) => nomes.includes(nome(t)));

/** Jogador novo, do tutorial ao resultado, só com toques na tela. */
const CASOS: [Alvo, Tamanho[]][] = [
  ["playgama", [QUADRO_PLAYGAMA, ...RESOLUCOES, ...MEDIAS]],
  ["gamepix", de("360x800", "800x450")],
  ["crazygames", de("390x844", "800x450")],
  ["web", de("360x800", "1366x768")],
];

for (const [alvo, tamanhos] of CASOS)
  for (const t of tamanhos)
    test(`${alvo} ${nome(t)}: tutorial e primeira partida até o fim`, async ({
      abrir,
    }) => {
      test.setTimeout(120_000);
      const jogo = await abrir(alvo, t, null);
      // Quem é novo cai direto na fase 1, com o guia.
      await expect(guia(jogo)).toBeVisible();
      await conferirGuia(jogo, "pista");
      await jogo.$(".coach-go").click();
      while (await jogo.$('.coach[data-step="word"]').count()) {
        await conferirGuia(jogo, "letra");
        await tocarLetraGuiada(jogo);
      }
      await conferirGuia(jogo, "confirmar");
      await jogo.$(".confirm-button").click();
      await expect(guia(jogo)).toHaveCount(0);
      await expect(jogo.$(".board .cell.correct").first()).toBeVisible();

      await jogarAteOFim(jogo, async (vez) => {
        if (vez === 1) await conferirPartida(jogo, "depois do tutorial");
      });
      await expect(resultado(jogo)).toBeVisible();
      await conferirResultado(jogo);
    });
