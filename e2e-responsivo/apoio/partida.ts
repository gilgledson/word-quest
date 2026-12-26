import levels from "../../src/data/levels.json" with { type: "json" };
import { positions } from "../../src/game/engine/grid";
import type { PuzzleWord } from "../../src/game/engine/types";
import { expect, type Jogo } from "./jogo";

const FASE_1 = levels[0];
/** Gabarito da fase 1: casa → letra. */
const GABARITO = Object.fromEntries(
  (FASE_1.words as PuzzleWord[]).flatMap((w) =>
    positions(w).map((c) => [c.key, c.letter]),
  ),
);

export const guia = (j: Jogo) => j.$(".coach-bubble");
export const resultado = (j: Jogo) => j.$(".result-sheet.open");
const confirmar = (j: Jogo) => j.$(".confirm-button");

/** Abre a próxima fase da Aventura a partir da tela inicial. */
export async function abrirFase(j: Jogo) {
  await j
    .$(':is(a.continue-button, a[href^="/play/"]):visible')
    .first()
    .click();
  await expect(j.$(".board .cell").first()).toBeVisible();
  await j.assentar();
}

/** O balão do tutorial cabe no quadro, não cobre a palavra e o anel está em cima da letra certa. */
export async function conferirGuia(j: Jogo, passo: string) {
  await j.assentar();
  const problemas = () =>
    j.frame.evaluate(() => {
      const ruins: string[] = [];
      const cx = (s: string) =>
        document.querySelector(s)?.getBoundingClientRect();
      const b = cx(".coach-bubble");
      if (!b) return ["sem balão"];
      if (
        b.left < -1 ||
        b.top < -1 ||
        b.right > innerWidth + 1 ||
        b.bottom > innerHeight + 1
      )
        ruins.push("o balão sai do quadro");
      for (const botao of document.querySelectorAll(".coach-bubble button")) {
        const r = botao.getBoundingClientRect();
        const alvo = document.elementFromPoint(
          (r.left + r.right) / 2,
          (r.top + r.bottom) / 2,
        );
        if (!alvo || !botao.contains(alvo))
          ruins.push(`"${botao.textContent}" coberto`);
      }
      const anel = cx(".coach-ring.tile");
      if (anel) {
        const x = (anel.left + anel.right) / 2;
        const y = (anel.top + anel.bottom) / 2;
        const naLetra = [...document.querySelectorAll("[data-tile]")].some(
          (t) => {
            const r = t.getBoundingClientRect();
            return (
              Math.abs((r.left + r.right) / 2 - x) < 4 &&
              Math.abs((r.top + r.bottom) / 2 - y) < 4
            );
          },
        );
        if (!naLetra) ruins.push("o anel não está em cima de uma letra");
        if (
          anel.left < b.right &&
          anel.right > b.left &&
          anel.top < b.bottom &&
          anel.bottom > b.top
        )
          ruins.push("o balão cobre a letra pedida");
      }
      return ruins;
    });
  // O guia remede a tela em até 1,2 s depois de cada mudança.
  await expect
    .poll(problemas, {
      message: `tutorial (${passo}), ${j.alvo} ${j.tamanho.w}×${j.tamanho.h}`,
      timeout: 4000,
    })
    .toEqual([]);
}

/** Toca na letra que o tutorial aponta. */
export async function tocarLetraGuiada(j: Jogo) {
  const letra = await j.$(".coach-progress strong").first().innerText();
  const antes = await j.$(".board .cell.pending").count();
  await j
    .$(".letter-bank [data-tile]")
    .filter({ hasText: letra })
    .first()
    .click();
  await expect(j.$(".board .cell.pending")).toHaveCount(antes + 1);
}

/** Fecha as dicas que aparecem durante o primeiro duelo (uma por mecânica nova). */
async function fecharDicas(j: Jogo) {
  const dica = j
    .$("#react-joyride-portal button, .tutorial-tip:not(.quiet) button")
    .filter({ hasText: "Entendi" });
  if (await dica.first().isVisible())
    await dica
      .first()
      .click({ timeout: 1500 })
      .catch(() => {}); // sumiu sozinha entre olhar e tocar
}

/** Joga a fase 1 até o resultado: põe cada letra do banco na casa certa, confirma e espera o rival. */
export async function jogarAteOFim(
  j: Jogo,
  aCadaVez?: (vez: number) => Promise<void>,
) {
  for (let vez = 1; vez <= 20; vez++) {
    // Espera a vez voltar ao jogador ou a partida acabar.
    await expect
      .poll(
        async () => {
          if (await resultado(j).count()) return "fim";
          await fecharDicas(j);
          // "Pular" a jogada do rival: o mesmo botão que o jogador apressado usa.
          const pular = j.$(".skip-rival");
          if (await pular.isVisible())
            await pular.click({ timeout: 1000 }).catch(() => {});
          // Palavra guiada (a segunda do tutorial também): o ✓ só libera com ela inteira.
          const guiada = (await j.$('.coach[data-step="word"]').count()) > 0;
          const pronta =
            ((await j.$(".confirm-button:enabled").count()) > 0 || guiada) &&
            !(await j.$("#react-joyride-portal [role=alertdialog]").count());
          return pronta ? "vez" : "espera";
        },
        { timeout: 25_000 },
      )
      .not.toBe("espera");
    if (await resultado(j).count()) return;
    await aCadaVez?.(vez);
    // Com o guia aberto só valem as letras dele, na ordem que ele pede.
    if (await j.$(".coach").count()) {
      for (let k = 0; k < 8; k++) {
        if (!(await j.$(".coach-progress strong").count())) break;
        const proxima = (
          await j.$(".coach-progress strong").innerText()
        ).trim();
        await j
          .$(".letter-bank [data-tile]")
          .filter({ hasText: new RegExp(`^${proxima}$`) })
          .first()
          .click();
      }
      await confirmar(j).click();
      await expect(j.$(".board .cell.pending")).toHaveCount(0);
      continue;
    }
    const { letras, vazias } = await j.frame.evaluate(() => ({
      letras: [...document.querySelectorAll<HTMLElement>("[data-tile]")].map(
        (t) => ({ id: t.dataset.tile!, letra: t.innerText.trim()[0] }),
      ),
      vazias: [
        ...document.querySelectorAll<HTMLElement>(".board [data-cell]"),
      ].flatMap((c) =>
        c.matches(".correct, .pending") ? [] : [c.dataset.cell!],
      ),
    }));
    for (const { id, letra } of letras) {
      const i = vazias.findIndex((c) => GABARITO[c] === letra);
      if (i < 0) continue;
      const [casa] = vazias.splice(i, 1);
      await j.$(`.board [data-cell="${casa}"]`).click();
      await j.$(`.letter-bank [data-tile="${id}"]`).click();
      await expect(j.$(`.board [data-cell="${casa}"]`)).toHaveClass(/pending/);
    }
    await confirmar(j).click();
    await expect(j.$(".board .cell.pending")).toHaveCount(0);
  }
  throw new Error("a partida não acabou em 20 vezes");
}

/**
 * O resultado cabe no quadro e o botão de seguir pode ser tocado. No celular em pé, com o cartão do
 * Grande Livro (primeira vitória), o botão fica abaixo da dobra: aqui basta alcançá-lo rolando a folha.
 */
export async function conferirResultado(j: Jogo) {
  await j.assentar();
  const seguir = j.$(".result-sheet .button:visible").first();
  await seguir.scrollIntoViewIfNeeded();
  await expect(seguir).toBeInViewport({ ratio: 0.95 });
  await seguir.click({ trial: true });
  const { folha, w, h } = await j.frame.evaluate(() => {
    const r = document.querySelector(".result-sheet")!.getBoundingClientRect();
    return { folha: r.toJSON() as DOMRect, w: innerWidth, h: innerHeight };
  });
  expect(folha.left, "resultado: esquerda").toBeGreaterThanOrEqual(-1);
  expect(folha.right, "resultado: direita").toBeLessThanOrEqual(w + 1);
  expect(folha.top, "resultado: alto").toBeGreaterThanOrEqual(-1);
  expect(folha.bottom, "resultado: baixo").toBeLessThanOrEqual(h + 1);
}
