import { expect, type Jogo } from "./jogo";

/**
 * Limites do tabuleiro, em px da tela do jogador (já com o palco reduzido). O menor valor em uso hoje é
 * 38px (320×568 e 585×344); no defeito da Playgama as casas tinham 5px.
 */
export const CASA_MINIMA = 34;
/** O tabuleiro ocupa pelo menos esta parte da largura OU da altura do quadro (hoje: 59% ou mais). */
export const TABULEIRO_MINIMO = 0.55;
/** Menor lado de um botão ou letra do banco (hoje: 23px, a letra em 585×344). */
export const CONTROLE_MINIMO = 22;
/**
 * Quadro deitado menor que o da Playgama (585×344): o palco 800×450 só reduz por igual, então os
 * mínimos caem um pouco. Vale até 480×300; menor que isso o jogo não promete nada.
 */
const QUADRO_MINUSCULO = { CASA_MINIMA: 30, CONTROLE_MINIMO: 18 };
/**
 * Nos menus há ícones pequenos de propósito (o "+" das moedas tem 14px em 640×360): aqui só se pega o
 * botão que encolheu até sumir.
 */
export const CONTROLE_MENU = 12;

interface Relatorio {
  casa: number;
  problemas: string[];
}

/**
 * Confere a partida na tela: tabuleiro grande e inteiro, controles visíveis, livres para o toque e sem
 * nada por cima. Devolve a menor medida das casas e a lista de problemas (vazia = tudo certo).
 */
export function medirPartida(jogo: Jogo): Promise<Relatorio> {
  const { w, h } = jogo.tamanho;
  const minusculo = w > h && (w < 585 || h < 344);
  return jogo.frame.evaluate(
    ({ CASA_MINIMA, TABULEIRO_MINIMO, CONTROLE_MINIMO }) => {
      const problemas: string[] = [];
      const W = innerWidth;
      const H = innerHeight;
      const px = (n: number) => Math.round(n * 10) / 10;
      const raiz = document.scrollingElement!;
      if (raiz.scrollWidth > W + 1 || raiz.scrollHeight > H + 1)
        problemas.push(
          `a partida rola: conteúdo ${raiz.scrollWidth}×${raiz.scrollHeight} num quadro ${W}×${H}`,
        );

      const dentro = (nome: string, el: Element) => {
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) {
          problemas.push(`${nome}: sem tamanho na tela`);
          return r;
        }
        if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)
          problemas.push(
            `${nome}: sai do quadro (${px(r.left)},${px(r.top)} a ${px(r.right)},${px(r.bottom)} em ${W}×${H})`,
          );
        // Cortado por uma caixa que esconde a sobra (overflow), mesmo dentro da janela.
        for (let p = el.parentElement; p && p !== raiz; p = p.parentElement) {
          if (getComputedStyle(p).overflow === "visible") continue;
          const c = p.getBoundingClientRect();
          if (
            r.left < c.left - 1.5 ||
            r.top < c.top - 1.5 ||
            r.right > c.right + 1.5 ||
            r.bottom > c.bottom + 1.5
          )
            problemas.push(`${nome}: cortado por .${p.className || p.tagName}`);
        }
        return r;
      };
      /** O ponto pertence ao elemento (nada por cima)? Centro e quatro pontos perto dos cantos. */
      const livre = (nome: string, el: Element) => {
        const r = el.getBoundingClientRect();
        for (const [fx, fy] of [
          [0.5, 0.5],
          [0.2, 0.2],
          [0.8, 0.2],
          [0.2, 0.8],
          [0.8, 0.8],
        ]) {
          const alvo = document.elementFromPoint(
            r.left + r.width * fx,
            r.top + r.height * fy,
          );
          if (alvo && (el.contains(alvo) || alvo.contains(el))) continue;
          problemas.push(
            `${nome}: coberto por ${alvo ? `<${alvo.tagName.toLowerCase()} class="${alvo.getAttribute("class") ?? ""}">` : "nada (fora da tela)"}`,
          );
          return;
        }
      };

      // 1. Tabuleiro
      const board = document.querySelector(".board");
      const casas = [...document.querySelectorAll(".board > .cell")];
      if (!board || !casas.length)
        return { casa: 0, problemas: ["o tabuleiro não está na tela"] };
      const b = dentro("tabuleiro", board);
      const lados = casas.map((c) => c.getBoundingClientRect());
      const casa = Math.min(...lados.flatMap((r) => [r.width, r.height]));
      if (casa < CASA_MINIMA)
        problemas.push(
          `casas do tabuleiro com ${px(casa)}px (mínimo ${CASA_MINIMA}px)`,
        );
      const torta = lados.find(
        (r) => r.height / r.width > 1.35 || r.width / r.height > 1.1,
      );
      if (torta)
        problemas.push(
          `casa deformada: ${px(torta.width)}×${px(torta.height)}`,
        );
      const parte = Math.max(b.width / W, b.height / H);
      if (parte < TABULEIRO_MINIMO)
        problemas.push(
          `tabuleiro pequeno: ${px(b.width)}×${px(b.height)} num quadro ${W}×${H} (${Math.round(parte * 100)}%, mínimo ${Math.round(TABULEIRO_MINIMO * 100)}%)`,
        );
      // Muitas casas cobertas são um problema só: a primeira e a contagem bastam.
      const ate = problemas.length;
      casas.forEach((c, i) => {
        if (c.matches(".letter, .clue")) livre(`casa ${i + 1}`, c);
      });
      const cobertas = problemas.splice(ate);
      if (cobertas.length)
        problemas.push(`${cobertas.length} casas cobertas (${cobertas[0]})`);

      // 2. Controles
      const controles: [string, Element[]][] = [
        ["letra do banco", [...document.querySelectorAll("[data-tile]")]],
        ["ferramenta", [...document.querySelectorAll(".puzzle-tools button")]],
        ["confirmar", [...document.querySelectorAll(".confirm-button")]],
        ["topo", [...document.querySelectorAll("header :is(a, button)")]],
      ];
      for (const [nome, els] of controles) {
        const vistos = els.filter((e) => e.getClientRects().length);
        if (!vistos.length && nome !== "letra do banco")
          problemas.push(`${nome}: nenhum na tela`);
        for (const el of vistos) {
          const quem = `${nome} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}"`;
          const r = dentro(quem, el);
          // O topo tem o "+" das moedas, pequeno de propósito.
          if (nome !== "topo" && Math.min(r.width, r.height) < CONTROLE_MINIMO)
            problemas.push(
              `${quem}: ${px(r.width)}×${px(r.height)}, pequeno demais para tocar`,
            );
          livre(quem, el);
        }
      }

      // 3. Blocos que nunca podem se sobrepor
      const blocos = [
        "header",
        ".board",
        ".selected-word",
        ".letter-bank",
        ".puzzle-tools",
      ].flatMap((s) => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r?.width && r.height ? [{ s, r }] : [];
      });
      for (let i = 0; i < blocos.length; i++)
        for (let k = i + 1; k < blocos.length; k++) {
          const [p, q] = [blocos[i], blocos[k]];
          const x =
            Math.min(p.r.right, q.r.right) - Math.max(p.r.left, q.r.left);
          const y =
            Math.min(p.r.bottom, q.r.bottom) - Math.max(p.r.top, q.r.top);
          if (x > 2 && y > 2)
            problemas.push(`${p.s} sobre ${q.s} (${px(x)}×${px(y)}px)`);
        }
      return { casa: px(casa), problemas };
    },
    {
      CASA_MINIMA,
      TABULEIRO_MINIMO,
      CONTROLE_MINIMO,
      ...(minusculo ? QUADRO_MINUSCULO : {}),
    },
  );
}

export async function conferirPartida(jogo: Jogo, quando = "partida") {
  await jogo.assentar();
  const { casa, problemas } = await medirPartida(jogo);
  expect
    .soft(
      problemas,
      `${quando}, ${jogo.alvo} ${jogo.tamanho.w}×${jogo.tamanho.h}`,
    )
    .toEqual([]);
  return casa;
}

/**
 * Confere uma tela de menu: sem rolagem lateral e com todo botão ou link alcançável (rolando até ele,
 * cabe na largura e nada fica por cima).
 */
export async function conferirTela(jogo: Jogo, tela: string) {
  await jogo.assentar();
  const problemas = await jogo.frame.evaluate((CONTROLE_MENU) => {
    const ruins: string[] = [];
    const W = innerWidth;
    const H = innerHeight;
    const raiz = document.scrollingElement!;
    if (raiz.scrollWidth > W + 1)
      ruins.push(`rolagem lateral: ${raiz.scrollWidth}px num quadro de ${W}px`);
    const controles = [
      ...document.querySelectorAll<HTMLElement>(
        "a[href], button, input, select, [role=tab], [role=button]",
      ),
    ].filter((e) => {
      const r = e.getBoundingClientRect();
      return (
        r.width > 1 &&
        r.height > 1 &&
        !e.closest("[inert], [aria-hidden=true], .sr-only") &&
        e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      );
    });
    if (!controles.length) ruins.push("nenhum botão ou link na tela");
    for (const el of controles) {
      el.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: "instant",
      });
      const r = el.getBoundingClientRect();
      const quem = `"${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}" (${el.className || el.tagName.toLowerCase()})`;
      const x = (r.left + r.right) / 2;
      const y = (r.top + r.bottom) / 2;
      if (x < 0 || y < 0 || x > W || y > H) {
        ruins.push(`${quem}: fora da tela`);
        continue;
      }
      if (r.left < -1 || r.right > W + 1)
        ruins.push(`${quem}: cortado na largura`);
      if (Math.max(r.width, r.height) < CONTROLE_MENU)
        ruins.push(`${quem}: ${Math.round(r.width)}×${Math.round(r.height)}`);
      const alvo = document.elementFromPoint(x, y);
      if (!alvo || !(el.contains(alvo) || alvo.contains(el)))
        ruins.push(
          `${quem}: coberto por <${alvo?.tagName.toLowerCase()} class="${alvo?.getAttribute("class") ?? ""}">`,
        );
    }
    for (const e of document.querySelectorAll("*"))
      if (e.scrollTop) e.scrollTop = 0;
    return ruins;
  }, CONTROLE_MENU);
  expect
    .soft(
      problemas,
      `${tela}, ${jogo.alvo} ${jogo.tamanho.w}×${jogo.tamanho.h}`,
    )
    .toEqual([]);
}
