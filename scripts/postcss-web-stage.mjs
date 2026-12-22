/**
 * Palco da web deitada (pedido do dono, 21/12/2026): na web deitada (de 780×440 para cima) o jogo é
 * desenhado num palco virtual do tamanho do iframe 800×450 da CrazyGames e ampliado por igual com
 * `zoom` no <html> (src/web/stage.ts). O zoom não muda as media queries, que continuam lendo a janela
 * real; por isso, no build:
 *
 * - cada `@media` de tamanho (largura, altura, orientação) ganha uma cópia `@container vp (...)`,
 *   que lê o tamanho do palco (o <body> é o container `vp` com a classe `.web-stage`);
 * - a original passa a valer só fora do palco (`:where(html:not(.web-stage))`, sem mudar a
 *   especificidade);
 * - unidades da janela (vh, dvh, vw…) viram `calc(N * var(--stage-vh, 1dvh))`: fora do palco a
 *   variável não existe e vale a unidade original (dvh cai para vh em navegador antigo); no palco, a fração do palco em px.
 *
 * No celular e no app nada muda: sem `.web-stage`, as media queries valem como antes e as cópias
 * `@container vp` nunca casam (não há container com esse nome).
 */
const SIZE_FEATURE = /\b(min-|max-)?(width|height|aspect-ratio|orientation)\b/;
const OTHER_FEATURE =
  /\b(prefers-[\w-]+|hover|any-hover|pointer|any-pointer|display-mode|resolution|color|forced-colors|print|scripting|update)\b/;
const UNIT =
  /(^|[^\w.-])(-?\d*\.?\d+)(dvh|svh|lvh|vh|dvw|svw|lvw|vw|vmin|vmax)\b/g;
const VAR = {
  // `--dvh` vale 1dvh onde o navegador conhece a unidade (stage.css); senão, 1vh.
  dvh: "--stage-vh, var(--dvh, 1vh)",
  svh: "--stage-vh, 1svh",
  lvh: "--stage-vh, 1lvh",
  vh: "--stage-vh, 1vh",
  dvw: "--stage-vw, 1dvw",
  svw: "--stage-vw, 1svw",
  lvw: "--stage-vw, 1lvw",
  vw: "--stage-vw, 1vw",
  vmin: "--stage-vmin, 1vmin",
  vmax: "--stage-vmax, 1vmax",
};

/** "(a) and (b), (c)" → "((a) and (b)) or ((c))"; null se a lista não serve para container. */
export function containerCondition(params) {
  const items = params
    .split(",")
    .map((s) =>
      s
        .trim()
        .replace(/^only\s+/i, "")
        .replace(/^(screen|all)\s+and\s+/i, ""),
    )
    .filter(Boolean);
  if (!items.length) return null;
  for (const it of items) {
    if (!SIZE_FEATURE.test(it) || OTHER_FEATURE.test(it)) return null;
    if (/^(not|screen|all|print)\b/i.test(it)) return null;
  }
  return items.length === 1
    ? items[0]
    : items.map((i) => `(${i})`).join(" or ");
}

const GUARD = ":where(html:not(.web-stage))";
/** Seletor que só vale fora do palco (mesma especificidade). */
export function guardSelector(sel) {
  const s = sel.trim();
  if (/^:root\b/.test(s)) return s.replace(/^:root/, ":root:not(.web-stage)");
  if (/^html\b/.test(s)) return s.replace(/^html/, "html:not(.web-stage)");
  return `${GUARD} ${s}`;
}

export function convertUnits(value) {
  if (!/\d(dvh|svh|lvh|vh|dvw|svw|lvw|vw|vmin|vmax)\b/.test(value))
    return value;
  // Não mexe dentro de url(...).
  return value
    .split(/(url\([^)]*\))/)
    .map((part) =>
      part.startsWith("url(")
        ? part
        : part.replace(
            UNIT,
            (_, pre, n, unit) => `${pre}calc(${n} * var(${VAR[unit]}))`,
          ),
    )
    .join("");
}

const guardRules = (node) => {
  node.walkRules((rule) => {
    // Regras de @keyframes (0%, from…) não têm seletor de elemento.
    if (rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name))
      return;
    rule.selectors = rule.selectors.map(guardSelector);
  });
};

/** "a calc(b (c) d) e" → ["a", "calc(b (c) d)", "e"]. */
function splitTop(value) {
  const out = [""];
  let depth = 0;
  for (const c of value.trim()) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (/\s/.test(c) && depth === 0) out.push("");
    else out[out.length - 1] += c;
  }
  return out.filter(Boolean);
}

/**
 * `translate`, `rotate` e `scale` soltos só existem no Chrome 104 e no Safari 14.1: o equivalente em
 * `transform` para quem não os conhece, ou null se não há (a tela só perde o enfeite).
 */
export function transformFallback(decls) {
  const own = {};
  for (const { prop, value } of decls) own[prop] = value;
  const parts = [];
  for (const [prop, fn] of [
    ["translate", "translate"],
    ["rotate", "rotate"],
    ["scale", "scale"],
  ]) {
    const value = own[prop];
    if (!value || value === "none") continue;
    // Porcentagem em scale() também é nova demais.
    if (prop === "scale" && /%|var\(/.test(value)) continue;
    parts.push(`${fn}(${splitTop(value).join(", ")})`);
  }
  if (own.transform && own.transform !== "none") parts.push(own.transform);
  if (parts.length) return parts.join(" ");
  return own.translate === "none" ? "none" : null;
}

/** Repete, logo depois da regra, o `transform` equivalente só para navegador antigo. */
function addTransformFallbacks(root, { AtRule }) {
  const rules = [];
  root.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name))
      return;
    if (rule.nodes.some((n) => /^(translate|rotate|scale)$/.test(n.prop ?? "")))
      rules.push(rule);
  });
  for (const rule of rules) {
    const value = transformFallback(
      rule.nodes.filter((n) => n.type === "decl"),
    );
    if (!value) continue;
    const copy = rule.clone({ nodes: [] });
    copy.append({ prop: "transform", value, source: rule.source });
    const at = new AtRule({
      name: "supports",
      params: "not (translate: 0)",
      source: rule.source,
    });
    at.append(copy);
    rule.after(at);
  }
}

/** ".a:hover::before" → ":where(.a:hover)::before" (especificidade zero). */
export function flatSelector(sel) {
  const s = sel.trim();
  const at = s.search(/::|:(before|after|first-line|first-letter)$/);
  const head = at < 0 ? s : s.slice(0, at);
  return (head ? `:where(${head})` : "") + (at < 0 ? "" : s.slice(at));
}

/**
 * `@layer` só existe no Chrome 99 e no Safari 15.4; antes disso o navegador ignora o bloco inteiro e
 * somem as classes do Tailwind (barra de baixo, abas). Cada bloco ganha uma cópia fora da camada, com
 * especificidade zero para continuar perdendo do nosso CSS, que só navegador sem `:has()` lê (não há
 * `@supports` para `@layer`; `:has()` chegou depois ou junto em todos).
 */
function addLayerFallbacks(root, { AtRule }) {
  for (const layer of root.nodes.filter(
    (n) => n.type === "atrule" && n.name === "layer" && n.nodes?.length,
  )) {
    const copy = new AtRule({
      name: "supports",
      params: "not selector(:has(a))",
      source: layer.source,
    });
    copy.append(layer.clone().nodes);
    copy.walkRules((rule) => {
      if (rule.parent.type === "rule") return;
      let up = rule.parent;
      while (up !== copy) {
        if (up.type === "rule" || /keyframes$/i.test(up.name ?? "")) return;
        up = up.parent;
      }
      rule.selectors = rule.selectors.map(flatSelector);
    });
    layer.after(copy);
  }
}

export default function webStage() {
  return {
    postcssPlugin: "web-stage",
    Once(root, postcss) {
      addTransformFallbacks(root, postcss);
      addLayerFallbacks(root, postcss);
      root.walkDecls((decl) => {
        if (decl.prop === "--dvh") return;
        if (decl.prop.startsWith("--") && !/\d(v[hw]|d?v[hw])/.test(decl.value))
          return;
        decl.value = convertUnits(decl.value);
      });
      const medias = [];
      root.walkAtRules("media", (at) => medias.push(at));
      // De dentro para fora não importa: as media queries do projeto não são aninhadas.
      for (const at of medias) {
        const cond = containerCondition(at.params);
        if (!cond) continue;
        const copy = at.clone({ name: "container", params: `vp ${cond}` });
        guardRules(at);
        at.after(copy);
      }
    },
  };
}
webStage.postcss = true;
