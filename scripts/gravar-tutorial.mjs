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

await page.goto(`${base}/play/vila-1`);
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
    new URL(`../src/data/${lang === "pt" ? "" : lang + "/"}levels.json`, import.meta.url),
    "utf8",
  ),
);
const strip = (w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const clueNow = async () =>
  ((await page.locator(".selected-clue").first().getAttribute("aria-label")) ?? "")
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
