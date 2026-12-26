/**
 * Aberturas seguidas da página. Na Playgama ~1% dos jogadores (todos no computador) ficam num ciclo
 * em que o jogo reabre a fase 1 a cada poucos segundos, sem colocar letra. Aqui fica medido como
 * cada abertura aconteceu, para separar F5 do jogador (`reload`) de uma página nova criada por
 * quem hospeda o jogo (`navigate`), e quantas aberturas houve no último minuto.
 */
const KEY = "wq_loads";
const WINDOW_MS = 60_000;
const MAX = 20;

export interface LoadInfo {
  /** Como o navegador abriu a página: navigate, reload, back_forward, prerender ou "?". */
  nav: string;
  /** Aberturas no último minuto, contando esta (1 = abertura normal). */
  quick: number;
  /** Segundos desde a abertura anterior no último minuto (-1 = nenhuma). */
  gap_s: number;
  /** O jogo roda dentro de outra página (iframe de portal). */
  framed: boolean;
  /** Tamanho da área do jogo em px CSS na abertura (no portal, o quadro em que ele foi aberto). */
  vw: number;
  vh: number;
}

/**
 * Idioma que o portal informou, como veio (ex.: "ru", "pt_br"); o jogo só tem pt, es e en, e o
 * resto abre em inglês. Fica guardado para ir junto com a abertura.
 */
let platformLang: string | undefined;
export function notePlatformLang(raw: string | undefined) {
  platformLang = (raw ?? "").trim().slice(0, 16) || "?";
}
export function platformLanguageSeen(): string | undefined {
  return platformLang;
}

function navType(): string {
  try {
    const entry = performance.getEntriesByType("navigation")[0] as
      PerformanceNavigationTiming | undefined;
    return entry?.type ?? "?";
  } catch {
    return "?";
  }
}

function framed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    // Outra origem bloqueia o acesso ao `top`: só acontece dentro de um iframe.
    return true;
  }
}

let info: LoadInfo | undefined;

/** Registra esta abertura (uma vez por página) e devolve como ela foi. */
export function noteLoad(at = Date.now(), storage?: Storage): LoadInfo {
  if (info) return info;
  let previous: number[] = [];
  let store: Storage | undefined;
  try {
    store = storage ?? localStorage;
    const raw: unknown = JSON.parse(store.getItem(KEY) ?? "[]");
    if (Array.isArray(raw))
      previous = raw.filter(
        (t): t is number =>
          typeof t === "number" && t <= at && at - t < WINDOW_MS,
      );
  } catch {
    /* Sem armazenamento: conta só esta abertura. */
  }
  const last = previous.length ? Math.max(...previous) : undefined;
  const recent = [...previous, at].slice(-MAX);
  try {
    store?.setItem(KEY, JSON.stringify(recent));
  } catch {
    /* Medição é opcional. */
  }
  info = {
    nav: navType(),
    quick: recent.length,
    gap_s: last === undefined ? -1 : Math.round((at - last) / 1000),
    framed: framed(),
    vw: Math.round(window.innerWidth || 0),
    vh: Math.round(window.innerHeight || 0),
  };
  return info;
}

/** Só para os testes. */
export function resetLoadBurst() {
  info = undefined;
  platformLang = undefined;
}
