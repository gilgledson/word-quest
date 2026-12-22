/**
 * Layout de tela deitada em navegador antigo (Chrome 88 a 104, Safari 14.1 a 15.6), pedido do dono em
 * 22/12/2026. O palco (stage.ts) depende de `@container` e `:has()`, que só existem do Chrome 105 em
 * diante. Este arquivo só é baixado por quem não os tem e refaz as folhas de estilo do jogo:
 *
 * - `@container vp (...)` vira `@media` ligado ou desligado conforme o tamanho do palco;
 * - `:has(X)` vira um atributo `data-has-N`, posto por um observador nos elementos que casam;
 * - `cqw` vira `var(--cqw)`, a largura do contêiner medida aqui.
 */
export type Size = { w: number; h: number };

/** Posição do parêntese que fecha o aberto em `open`. */
function closing(s: string, open: number) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")" && --depth === 0) return i;
  }
  return s.length;
}

const px = (v: string) => parseFloat(v) * (/r?em$/.test(v) ? 16 : 1);

/** Uma condição simples: `max-height:540px`, `height<=540px`, `orientation:portrait`. */
function feature(f: string, { w, h }: Size) {
  const o = /^orientation:(\w+)$/.exec(f);
  if (o) return (o[1] === "portrait") === h >= w;
  const m =
    /^(min|max)-(width|height):([\d.]+\w+)$/.exec(f) ??
    (() => {
      const r = /^(width|height)(<=|>=)([\d.]+\w+)$/.exec(f);
      return r && [f, r[2] === ">=" ? "min" : "max", r[1], r[3]];
    })();
  if (!m) return false;
  const size = m[2] === "width" ? w : h;
  return m[1] === "min" ? size >= px(m[3]!) : size <= px(m[3]!);
}

/** `((a) and (b)) or (c)` com o tamanho dado. */
export function matchesSize(cond: string, size: Size): boolean {
  const s = cond.trim();
  for (const op of [" or ", " and "]) {
    const parts: string[] = [];
    let depth = 0;
    let from = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "(") depth++;
      else if (s[i] === ")") depth--;
      else if (!depth && s.startsWith(op, i)) {
        parts.push(s.slice(from, i));
        from = i + op.length;
      }
    }
    if (!parts.length) continue;
    parts.push(s.slice(from));
    return op === " or "
      ? parts.some((p) => matchesSize(p, size))
      : parts.every((p) => matchesSize(p, size));
  }
  if (s.startsWith("(") && closing(s, 0) === s.length - 1)
    return matchesSize(s.slice(1, -1), size);
  return feature(s.replace(/\s+/g, ""), size);
}

/** Troca cada `:has(X)` por um atributo; `args` guarda os X já vistos (o índice é o nome). */
export function replaceHas(css: string, args: string[]) {
  let out = "";
  let at = 0;
  for (;;) {
    const i = css.indexOf(":has(", at);
    if (i < 0) return out + css.slice(at);
    const end = closing(css, i + 4);
    // `@supports not selector(:has(a))` tem de continuar valendo.
    if (css.slice(i - 9, i) === "selector(") {
      out += css.slice(at, end + 1);
    } else {
      const raw = css.slice(i + 5, end).trim();
      const zero = /^:where\((.*)\)$/.exec(raw);
      const arg = zero ? zero[1]! : raw;
      let n = args.indexOf(arg);
      if (n < 0) n = args.push(arg) - 1;
      // Mesma especificidade do `:has()`: a do argumento.
      out +=
        css.slice(at, i) +
        (zero ? `:where([data-has-${n}])` : `[data-has-${n}]`);
    }
    at = end + 1;
  }
}

const CONTAINER = /@container\s+(vp\s*)?(\([^{]*)\{/g;

/** Liga ou desliga as regras de contêiner para o palco atual (`null` = fora do palco). */
export function resolveContainers(
  css: string,
  stage: Size | null,
  inner: Size,
) {
  return css.replace(CONTAINER, (_, vp: string | undefined, cond: string) => {
    const size = vp ? stage : inner;
    return size && matchesSize(cond, size) ? "@media all{" : "@media not all{";
  });
}

/** Vírgulas fora de parênteses. */
function splitList(s: string) {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i <= s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (i === s.length || (s[i] === "," && !depth)) {
      out.push(s.slice(from, i).trim());
      from = i + 1;
    }
  }
  return out;
}

/** Elementos que casariam com `:has(arg)`. */
export function hasHosts(arg: string, root: Document) {
  const hosts = new Set<Element>();
  for (const item of splitList(arg)) {
    const comb = /^[>+~]/.exec(item)?.[0] ?? "";
    const sel = comb ? item.slice(1).trim() : item;
    if (comb === "+" || comb === "~") {
      // `+ .a li`: o vizinho casa com `.a` e tem `li` dentro.
      const [, head, rest] = /^([^\s>]+)(.*)$/.exec(sel)!;
      for (const el of Array.from(root.querySelectorAll(head!))) {
        if (rest && !el.querySelector(`:scope ${rest}`)) continue;
        let prev = el.previousElementSibling;
        while (prev) {
          hosts.add(prev);
          prev = comb === "~" ? prev.previousElementSibling : null;
        }
      }
      continue;
    }
    for (const el of Array.from(root.querySelectorAll(sel)))
      for (let up = el.parentElement; up; up = up.parentElement)
        if (!hosts.has(up) && up.querySelector(`:scope ${comb} ${sel}`))
          hosts.add(up);
  }
  return hosts;
}

const args: string[] = [];
const sheets: { css: string; style: HTMLStyleElement }[] = [];
let containers = "";
let stage: Size | null = null;
let last = "";

function render() {
  const inner = stage
    ? { w: 400, h: stage.h }
    : { w: window.innerWidth - 32, h: window.innerHeight };
  const key = JSON.stringify([stage, inner, sheets.length]);
  if (key === last) return;
  last = key;
  for (const s of sheets) {
    const css = resolveContainers(s.css, stage, inner);
    if (s.style.textContent !== css) s.style.textContent = css;
  }
}

/** Tamanho do palco, a cada giro ou mudança de janela (`null` = palco desligado). */
export function setLegacyStage(size: Size | null) {
  stage = size;
  render();
}

function mark() {
  args.forEach((arg, n) => {
    const name = `data-has-${n}`;
    const hosts = hasHosts(arg, document);
    for (const el of Array.from(document.querySelectorAll(`[${name}]`)))
      if (!hosts.has(el)) el.removeAttribute(name);
    hosts.forEach((el) => {
      if (!el.hasAttribute(name)) el.setAttribute(name, "");
    });
  });
  if (containers)
    for (const el of Array.from(
      document.querySelectorAll<HTMLElement>(containers),
    )) {
      const value = `${el.clientWidth / 100}px`;
      if (el.style.getPropertyValue("--cqw") !== value)
        el.style.setProperty("--cqw", value);
    }
}

async function adopt(link: HTMLLinkElement) {
  if (link.dataset.legacy) return;
  link.dataset.legacy = "1";
  const text = await fetch(link.href).then((r) => {
    if (!r.ok) throw new Error(`css ${r.status}`);
    return r.text();
  });
  // O texto sai do arquivo e vai para a página: os endereços relativos mudam de base.
  const css = replaceHas(text, args)
    .replace(
      /url\((["']?)(\.{1,2}\/[^)"']+)\1\)/g,
      (_, _q, path: string) => `url("${new URL(path, link.href).href}")`,
    )
    .replace(/(-?[\d.]+)cqw\b/g, "calc($1 * var(--cqw, 1vw))");
  for (const m of css.matchAll(
    /([^{};]+)\{[^{}]*container-type:\s*inline-size/g,
  ))
    if (!m[1]!.includes("@") && !m[1]!.includes("\\"))
      containers += (containers ? "," : "") + m[1]!.trim();
  const style = document.createElement("style");
  link.after(style);
  sheets.push({ css, style });
  render();
  link.media = "not all";
}

const links = () =>
  Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
  ).filter((l) => new URL(l.href).origin === location.origin);

/** Refaz as folhas da página e passa a acompanhar as que chegarem depois (partida, Livro, Torre). */
export async function startLegacyCss() {
  await Promise.all(links().map(adopt));
  mark();
  new MutationObserver(mark).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "aria-modal"],
  });
  document.addEventListener("focusin", mark);
  document.addEventListener("focusout", mark);
  new MutationObserver(() => {
    for (const link of links())
      if (!link.dataset.legacy)
        adopt(link).then(mark, () => {
          // Sem o texto, fica a folha original.
        });
  }).observe(document.head, { childList: true });
}
