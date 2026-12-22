import { test } from "./apoio/jogo";
import { conferirTela } from "./apoio/medidas";
import { irPara, TELAS } from "./apoio/telas";
import { nome, QUADRO_PLAYGAMA, RESOLUCOES } from "./apoio/tamanhos";

// O site usa as mesmas telas; a Playgama é o portal em que o tamanho do quadro varia mais.
for (const alvo of ["playgama", "web"] as const)
  test.describe(`telas em ${alvo}`, () => {
    for (const t of [...RESOLUCOES, QUADRO_PLAYGAMA])
      for (const tela of TELAS)
        test(`${tela} ${nome(t)}`, async ({ abrir }) => {
          const jogo = await irPara(abrir, alvo, t, tela);
          await conferirTela(jogo, tela);
        });
  });
