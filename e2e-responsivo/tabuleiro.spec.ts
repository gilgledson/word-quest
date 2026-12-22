import { test } from "./apoio/jogo";
import { conferirPartida } from "./apoio/medidas";
import { abrirFase } from "./apoio/partida";
import { MEDIAS, nome, QUADRO_PLAYGAMA, RESOLUCOES } from "./apoio/tamanhos";

for (const alvo of ["playgama", "web", "gamepix", "crazygames"] as const)
  test.describe(`partida em ${alvo}`, () => {
    for (const t of [...RESOLUCOES, ...MEDIAS, QUADRO_PLAYGAMA])
      test(nome(t), async ({ abrir }) => {
        const jogo = await abrir(alvo, t);
        await abrirFase(jogo);
        await conferirPartida(jogo);
      });
  });
