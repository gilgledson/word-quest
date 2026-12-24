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
      // Começa já nas letras: sem balão de texto da pista.
      while (await jogo.$('.coach[data-step="word"]').count()) {
        await conferirGuia(jogo, "letra");
        await tocarLetraGuiada(jogo);
      }
      await conferirGuia(jogo, "confirmar");
      // O guia da primeira palavra sai. Com o rival rápido, o da segunda já pode estar na tela e
      // trocar o ✓ (travado de novo) no meio do toque: vale o efeito, a palavra confirmada.
      await expect(async () => {
        if (await jogo.$('.coach[data-step="confirm"]').count())
          await jogo.$(".confirm-button").dispatchEvent("click");
        await expect(jogo.$('.coach[data-step="confirm"]')).toHaveCount(0, {
          timeout: 1000,
        });
      }).toPass({ timeout: 15_000 });
      await expect(jogo.$(".board .cell.correct").first()).toBeVisible();

      let livre = false;
      await jogarAteOFim(jogo, async (vez) => {
        // Na volta da vez, a segunda palavra vem guiada, com a charada resolvida (sem balão).
        if (vez === 1) {
          await expect(jogo.$(".coach-riddle")).toBeVisible();
          await conferirGuia(jogo, "letra");
        } else if (!livre) {
          await conferirPartida(jogo, "depois do tutorial");
          livre = true;
        }
      });
      expect(livre).toBe(true);
      await expect(resultado(jogo)).toBeVisible();
      await conferirResultado(jogo);
    });
