// Grava a primeira partida (fase 1, tutorial) para o vídeo narrado da Lia.
// Uso: node scripts/gravar-tutorial.mjs <pt|es|en> <url-base> <pasta-de-saída>
// Sai: frames/*.jpg + frames.txt (concat do ffmpeg com as durações reais) + eventos.json.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [lang = "pt", base = "http://localhost:5223", out = "gravacao"] =
  process.argv.slice(2);
const dir = join(out, lang);
mkdirSync(join(dir, "frames"), { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 360, height: 780 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: { pt: "pt-BR", es: "es-419", en: "en-US" }[lang],
});
await context.addInitScript((l) => {
  localStorage.setItem("wordquest.lang", l);
}, lang);
const page = await context.newPage();

// Esconde as orientações do tutorial (a Lia explica) e desenha o toque e os destaques do vídeo.
const CSS = `
  .coach, .tutorial-tip, .react-joyride__overlay, .react-joyride__spotlight,
  [class*="react-joyride"], .__floater, .match-toast { display: none !important; }
  .rec-tap { position: fixed; z-index: 99999; width: 46px; height: 46px; margin: -23px 0 0 -23px;
    border-radius: 50%; background: rgba(255,255,255,.55); border: 3px solid #fff;
    box-shadow: 0 0 0 3px rgba(18,99,207,.55), 0 4px 14px rgba(0,0,0,.35);
    pointer-events: none; animation: rec-tap .6s ease-out forwards; }
  @keyframes rec-tap { 0% { transform: scale(.4); opacity: 1 } 60% { transform: scale(1); opacity: 1 }
    100% { transform: scale(1.35); opacity: 0 } }
  .rec-ring { position: fixed; z-index: 99998; pointer-events: none; border-radius: 12px;
    border: 4px solid #ffd23f; box-shadow: 0 0 0 4px rgba(255,210,63,.35), 0 0 22px rgba(255,210,63,.8);
    animation: rec-ring 1s ease-in-out infinite alternate; }
  @keyframes rec-ring { from { opacity: .55 } to { opacity: 1 } }
`;

const t0 = { v: 0 };
const events = [];
const mark = (name) => {
  const t = (Date.now() - t0.v) / 1000;
  events.push({ name, t });
  console.log(`${t.toFixed(2)}s ${name}`);
};
const sleepUntil = async (s) => {
  const wait = t0.v + s * 1000 - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
};

/** Destaca (anel amarelo) os elementos do seletor por `ms`. */
const ring = (selector, ms = 3000, pad = 3) =>
  page.evaluate(
    ([sel, ms, pad]) => {
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const d = document.createElement("div");
        d.className = "rec-ring";
        Object.assign(d.style, {
          left: `${r.left - pad}px`,
          top: `${r.top - pad}px`,
          width: `${r.width + pad * 2}px`,
          height: `${r.height + pad * 2}px`,
        });
        document.body.append(d);
        setTimeout(() => d.remove(), ms);
      }
    },
    [selector, ms, pad],
  );
/** Toca no elemento mostrando o círculo de toque. */
const tap = async (locator) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error("sem caixa para tocar");
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.evaluate(
    ([x, y]) => {
      const d = document.createElement("div");
      d.className = "rec-tap";
      Object.assign(d.style, { left: `${x}px`, top: `${y}px` });
      document.body.append(d);
      setTimeout(() => d.remove(), 700);
    },
    [x, y],
  );
  await locator.click();
};

await page.goto(
  `${base}/play/${{ pt: "vila-1", es: "aldea-1", en: "village-1" }[lang]}`,
);
await page.locator(".board .cell").first().waitFor();
// A própria oferta do vídeo aparece na 1ª partida: a gravação segue sem ela.
const offer = page.locator(".tutorial-video-skip");
if (await offer.isVisible().catch(() => false)) await offer.click();
await page.addStyleTag({ content: CSS });
await page.waitForTimeout(1500);

// Palavra guiada: as casas acesas pelo tutorial (o coach está escondido, mas o recorte da palavra
// vem do data-cell do guia). Lemos a resposta direto do estado da tela.
const guide = await page.evaluate(() => {
  const clue = document.querySelector(".selected-clue");
  return {
    clue: clue?.getAttribute("aria-label") ?? clue?.textContent ?? "",
    cells: [...document.querySelectorAll(".board .cell.letter.active")].map(
      (c) => c.getAttribute("data-cell"),
    ),
  };
});
console.log("pista:", guide.clue, "casas:", guide.cells.join(","));
// As letras do banco que o tutorial pôs na ordem da palavra.
const bankTiles = page.locator(".letter-bank button:not(.joker)");

// Captura por screencast (nítido, na escala 2×).
const cdp = await context.newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  frames.push({ ts: f.metadata.timestamp, data: f.data });
  await cdp
    .send("Page.screencastFrameAck", { sessionId: f.sessionId })
    .catch(() => {});
});
await cdp.send("Page.startScreencast", {
  format: "jpeg",
  quality: 92,
  maxWidth: 720,
  maxHeight: 1560,
  everyNthFrame: 1,
});
t0.v = Date.now();
mark("inicio");

// Cena 2 — o tabuleiro: pistas (casas cinza) e depois as casas da resposta.
await sleepUntil(1.0);
mark("pistas");
await ring(".board .cell.clue", 3200, 0);
await sleepUntil(4.6);
mark("casas-da-resposta");
await ring(".board .cell.letter.active", 3000, 0);

// Cena 3 — a pista do tutorial e as letras tocadas uma a uma.
await sleepUntil(8.6);
mark("pista-tutorial");
await ring(".selected-clue", 2600, 2);
await sleepUntil(11.0);
mark("letras");
const n = guide.cells.length;
for (let i = 0; i < n; i++) {
  // O tutorial só aceita a letra que a próxima casa pede: tenta as peças até uma entrar.
  const before = await page.locator(".board .cell.pending").count();
  const count = await bankTiles.count();
  for (let k = 0; k < count; k++) {
    const t = bankTiles.nth(k);
    if (!(await t.isVisible()) || (await t.isDisabled())) continue;
    await tap(t);
    await page.waitForTimeout(150);
    if ((await page.locator(".board .cell.pending").count()) > before) break;
  }
  await page.waitForTimeout(900);
}

// Cena 4 — confirmar e ver os pontos subirem.
await sleepUntil(16.6);
mark("confirmar");
await tap(page.locator(".confirm-button"));
await sleepUntil(18.4);
await ring('[data-testid="duelist-player"]', 3500, 4);

// Cena 5 — vez do rival (letras roxas). No tutorial o rival erra a 1ª vez de propósito: passamos a
// vez até ele pôr letras (o trecho de espera sai na edição).
for (let tries = 0; tries < 6; tries++) {
  await page.waitForTimeout(3500);
  if (await page.locator(".board .cell.owner-ai").count()) break;
  const pass = page.locator(".confirm-button");
  if (await pass.isEnabled().catch(() => false)) {
    mark("passar");
    await pass.click();
  }
  await page
    .locator(".board .cell.owner-ai")
    .first()
    .waitFor({ timeout: 9000 })
    .catch(() => {});
}
mark("rival-jogou");
await page.waitForTimeout(600);
await ring(".board .cell.owner-ai", 3500, 0);
await page.waitForTimeout(800);
await ring('[data-testid="duelist-rival"]', 3000, 4);
await page.waitForTimeout(3500);

// Cena nova — sua vez de novo: o banco NÃO forma a palavra; só as letras que encaixam vão para as
// casas da pista escolhida, e o resto fica guardado no banco.
const levels = JSON.parse(
  readFileSync(
    new URL(
      `../src/data/${lang === "pt" ? "" : lang + "/"}levels.json`,
      import.meta.url,
    ),
    "utf8",
  ),
);
const strip = (w) =>
  w
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
const clueNow = async () =>
  (
    (await page.locator(".selected-clue").first().getAttribute("aria-label")) ??
    ""
  )
    .replace(/^[^:]*:\s*/, "")
    .replace(/,[^,]*$/, "")
    .trim();
mark("sua-vez");
await ring(".letter-bank", 2600, 4);
await page.waitForTimeout(2800);
const secondClue = await clueNow();
const answer = strip(
  levels[0].words.find((w) => w.clue === secondClue)?.answer ?? "",
);
console.log("segunda pista:", await clueNow(), answer);
mark("letras-que-encaixam");
for (const letter of answer) {
  const t = page
    .locator(".letter-bank")
    .getByRole("button", { name: new RegExp(` ${letter}$`) })
    .first();
  if (!(await t.count())) continue;
  await tap(t);
  await page.waitForTimeout(1000);
}
mark("sobra");
await ring(".letter-bank button:not(:disabled):not(.used)", 2400, 2);
await page.waitForTimeout(2600);
await tap(page.locator(".confirm-button"));
mark("confirmou-2");
await page.waitForTimeout(2500);

// Cena — "sei a palavra, mas não tenho todas as letras": na 3ª vez o jogador conhece a resposta
// da pista, joga só as letras que tem (em duas palavras ao mesmo tempo) e confirma.
// Espera a vez voltar (o rival joga depois do confirmar).
await page
  .locator(".board .cell.last-bot")
  .first()
  .waitFor({ timeout: 20_000 })
  .catch(() => {});
await page.waitForTimeout(2500);
// A pista e as casas saem do tabuleiro e do banco desta gravação: a palavra com mais letras no banco
// (faltando pelo menos uma) e uma casa de outra palavra para a letra que sobra.
const INCOMPLETA = await page.evaluate((words) => {
  const el = (k) => document.querySelector(`.board [data-cell="${k}"]`);
  const free = (k) =>
    el(k) && !/correct|bot-reveal|pending/.test(el(k).className);
  const bank = [
    ...document.querySelectorAll(
      ".letter-bank button:not(:disabled):not(.used)",
    ),
  ].flatMap(
    (b) => / (\S)$/.exec(b.getAttribute("aria-label") ?? "")?.[1] ?? [],
  );
  const cellsOf = (w) =>
    [...w.answer].map((letter, i) => [
      w.direction === "horizontal"
        ? `${w.startRow},${w.startCol + i}`
        : `${w.startRow + i},${w.startCol}`,
      letter,
    ]);
  const plays = (w, letters) => {
    const left = [...letters];
    const open = cellsOf(w).filter(([k]) => free(k));
    const put = open.filter(([, l]) => {
      const i = left.indexOf(l);
      if (i >= 0) left.splice(i, 1);
      return i >= 0;
    });
    return { w, put, left, missing: open.length - put.length };
  };
  const first = words
    .map((w) => plays(w, bank))
    .filter((p) => p.missing && p.put.length)
    .sort((a, b) => b.put.length - a.put.length)[0];
  if (!first) return null;
  const used = new Set(cellsOf(first.w).map(([k]) => k));
  const second = words
    .filter((w) => w !== first.w)
    .flatMap((w) => plays(w, first.left).put)
    .find(([k]) => !used.has(k));
  return {
    clue: first.w.clue,
    first: first.put,
    second: second ? [second] : [],
  };
}, levels[0].words);
console.log("palavra incompleta:", JSON.stringify(INCOMPLETA));
if (INCOMPLETA) {
  const tileFor = (letter) =>
    page
      .locator(".letter-bank")
      .getByRole("button", { name: new RegExp(` ${letter}$`) })
      .first();
  const cell = (k) => page.locator(`.board [data-cell="${k}"]`);
  mark("sei-a-palavra");
  await tap(page.locator(`[aria-label*=": ${INCOMPLETA.clue},"]`).first());
  await page.waitForTimeout(400);
  await ring(".selected-clue", 3400, 2);
  await ring(".board .cell.letter.active", 3400, 0);
  await page.waitForTimeout(3800);
  mark("sem-a-letra");
  await ring(".letter-bank", 3000, 4);
  await page.waitForTimeout(3600);
  mark("joga-as-que-tem");
  // Arrasta a peça até a casa: a pista escolhida continua valendo (tocar na casa trocaria a direção).
  const drag = async (letter, k) => {
    const from = await tileFor(letter).boundingBox();
    const to = await cell(k).boundingBox();
    if (!from || !to) return;
    const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const b = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
    await page.evaluate(
      ([x, y]) => {
        const d = document.createElement("div");
        d.className = "rec-tap";
        Object.assign(d.style, { left: `${x}px`, top: `${y}px` });
        document.body.append(d);
        setTimeout(() => d.remove(), 700);
      },
      [a.x, a.y],
    );
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 8 });
    await page.mouse.move(b.x, b.y, { steps: 8 });
    await page.mouse.up();
  };
  for (const [k, letter] of [...INCOMPLETA.first, ...INCOMPLETA.second]) {
    await drag(letter, k);
    await page.waitForTimeout(650);
  }
  await page.waitForTimeout(700);
  mark("confirma-incompleta");
  await tap(page.locator(".confirm-button"));
  await page.waitForTimeout(3000);
}

// Cena 6 — casas 2× e 3×.
mark("multiplicadores");
await ring(".board .cell.mult", 4000, 0);
await page.waitForTimeout(4500);
mark("fim");
await page.waitForTimeout(1500);

await cdp.send("Page.stopScreencast");
await browser.close();

// Frames com a duração real de cada um (a tela só manda frame quando muda).
let list = "";
frames.forEach((f, i) => {
  const name = `f${String(i).padStart(5, "0")}.jpg`;
  writeFileSync(join(dir, "frames", name), Buffer.from(f.data, "base64"));
  const next = frames[i + 1]?.ts ?? f.ts + 0.04;
  list += `file 'frames/${name}'\nduration ${(next - f.ts).toFixed(4)}\n`;
});
if (frames.length) {
  list += `file 'frames/f${String(frames.length - 1).padStart(5, "0")}.jpg'\n`;
}
writeFileSync(join(dir, "frames.txt"), list);
// Tempo dos eventos relativo ao primeiro frame.
const first = frames[0]?.ts ?? 0;
writeFileSync(
  join(dir, "eventos.json"),
  JSON.stringify(
    { guide, firstFrameWall: first, t0: t0.v / 1000, events },
    null,
    2,
  ),
);
console.log(`${frames.length} frames em ${dir}`);
