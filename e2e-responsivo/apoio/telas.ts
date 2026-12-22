import { expect, VETERANO, type Alvo, type Jogo, type Progresso } from "./jogo";
import type { Tamanho } from "./tamanhos";
import levels from "../../src/data/levels.json" with { type: "json" };

const ROTAS = {
  inicio: "/",
  casual: "/casual",
  diario: "/daily",
  loja: "/loja",
  livro: "/livro",
  perfil: "/profile",
  torre: "/torre",
} as const;
export type Tela = keyof typeof ROTAS;
export const TELAS = Object.keys(ROTAS) as Tela[];

/** A Torre só abre para quem venceu a Aventura inteira. */
const CAMPEAO: Progresso = {
  ...VETERANO,
  stars: Object.fromEntries(levels.map((l) => [l.id, 3])),
};

/** Abre o jogo na tela pedida, pelos links dela (nos portais a tela não tem endereço próprio). */
export async function irPara(
  abrir: (a: Alvo, t: Tamanho, p?: Progresso) => Promise<Jogo>,
  alvo: Alvo,
  tamanho: Tamanho,
  tela: Tela,
) {
  const jogo = await abrir(
    alvo,
    tamanho,
    tela === "torre" ? CAMPEAO : VETERANO,
  );
  if (tela !== "inicio") {
    const link = jogo.$(`a[href="${ROTAS[tela]}"]:visible`).first();
    await expect(link).toBeVisible();
    await link.click();
    await expect(jogo.$(".loading")).toHaveCount(0);
  }
  await jogo.assentar();
  if (tela === "torre") {
    // A Torre centraliza o andar atual ao abrir, às vezes antes de as imagens terem altura (o andar
    // do jogador fica escondido). Aqui, com tudo carregado, centraliza de novo: a imagem é sempre a mesma.
    await jogo
      .$('[aria-current="step"]')
      .evaluate((andar) => andar.scrollIntoView({ block: "center" }));
    await jogo.assentar();
  }
  return jogo;
}
