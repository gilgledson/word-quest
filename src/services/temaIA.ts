/**
 * Crie seu tema no aparelho: os temas criados (lista de palavras + grades montadas) ficam guardados
 * aqui, no armazenamento local; a criação de um tema novo chama a Function `temaIA` e continua
 * mesmo se o jogador sair da tela (o aviso de pronto aparece em qualquer tela, ver TemaIABanner).
 *
 * Pagamento: o preço sai das moedas ao começar e volta se a criação falhar; com o vídeo do dia, o
 * tema sai de graça (o crédito do vídeo só é gasto quando o tema fica pronto).
 */
import { create } from "zustand";
import { isPortal } from "./platform";
import { today } from "../data/catalog";
import { serverLang } from "../i18n";
import {
  TEMA_IA_PRICE,
  bancoDe,
  bancoDoTema,
  limparTema,
  novaGrade,
  novoTemaId,
  temaDaGrade,
  type TemaEntrada,
  type TemaIA,
  type TemaIASize,
  type TemaResposta,
} from "../game/temaIA";
import type { Lang } from "../i18n";
import { usePlayer } from "../stores/player";
import { currentMode } from "./appCheckMode";
import { coinSource } from "./coinFlow";
import { onlineConfigured } from "./firebaseConfig";
import { track } from "./telemetry";

const KEY = "wordquest.temasIA";
/** Temas guardados no aparelho (os mais antigos saem). */
const MAX_TEMAS = 20;
/** Tentativas de montagem por grade no aparelho (cada uma leva alguns milissegundos). */
const TRIES = 30;

/**
 * Banco do idioma (palavras curtas do jogo com pista revisada) que completa as grades do tema.
 * Carrega à parte (fora do pacote principal) assim que este módulo abre; enquanto não chega, a
 * grade sai só com as palavras do tema.
 */
const bancos: Partial<Record<Lang, TemaEntrada[]>> = {};
const carregando: Partial<Record<Lang, Promise<TemaEntrada[]>>> = {};
const arquivosBanco = import.meta.glob<{ default: [string, string][] }>(
  "../game/bancoTema/*.json",
);
export function carregarBanco(l: Lang = serverLang()): Promise<TemaEntrada[]> {
  return (carregando[l] ??= (
    arquivosBanco[`../game/bancoTema/${l}.json`]?.() ??
    Promise.resolve({ default: [] })
  )
    .then((m) => (bancos[l] = bancoDe(m.default)))
    .catch(() => {
      delete carregando[l];
      return [];
    }));
}
void carregarBanco().catch(() => {});

export type TemaErro = "limite" | "verificacao" | "offline" | "falha" | "grade";
export type Criacao =
  | {
      status: "criando";
      pedido: string;
      size: TemaIASize;
      gratis: boolean;
      at: number;
    }
  | { status: "pronto"; temaId: string; gradeId: string; visto: boolean }
  | {
      status: "erro";
      pedido: string;
      size: TemaIASize;
      gratis: boolean;
      erro: TemaErro;
    };

interface Saved {
  temas: TemaIA[];
  /** Partidas começadas por tema (id do tema → quantas). */
  partidas: Record<string, number>;
  /** Dia em que o vídeo do tema grátis foi assistido e ainda não usado. */
  gratisDia?: string;
  /** Dia em que o tema grátis do vídeo já foi usado. */
  gratisUsado?: string;
  /** Criações que o servidor ainda deixa fazer no dia (UTC, como o servidor conta). */
  restantes?: { dia: string; n: number };
  /** O jogador já abriu o Crie seu tema (ou fechou o aviso da tela inicial): o aviso some. */
  homeVisto?: boolean;
  /** Nota (1 a 5) que o jogador deu a cada tema (id do tema → nota): pede uma vez por tema. */
  notas?: Record<string, number>;
}
interface Store extends Saved {
  criacao?: Criacao;
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (s && Array.isArray(s.temas))
      return { ...s, partidas: s.partidas ?? {} };
  } catch {
    /* Armazenamento indisponível ou corrompido: começa vazio. */
  }
  return { temas: [], partidas: {} };
}

export const useTemasIA = create<Store>(() => load());

function save() {
  const {
    temas,
    partidas,
    gratisDia,
    gratisUsado,
    restantes,
    homeVisto,
    notas,
  } = useTemasIA.getState();
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        temas,
        partidas,
        gratisDia,
        gratisUsado,
        restantes,
        homeVisto,
        notas,
      }),
    );
  } catch {
    /* Sem espaço: os temas valem só nesta sessão. */
  }
}
const setSaved = (fn: (s: Store) => Partial<Store>) => {
  useTemasIA.setState(fn);
  save();
};

/**
 * O recurso aparece quando o app fala com o Firebase e tem App Check (a Function só aceita o jogo
 * verificado; o jogo web sem chave do reCAPTCHA fica sem o recurso, em vez de dar erro sempre).
 */
export const temaIAAvailable = () =>
  // Portal (CrazyGames, GameDistribution): texto livre é conteúdo gerado por usuário (exige moderação lá).
  !isPortal() &&
  ((onlineConfigured && currentMode() !== "off") || fake() !== null);

/** Temas do idioma em uso (as pistas são do idioma em que o tema foi criado). */
export const temasDoIdioma = (temas: TemaIA[]) =>
  temas.filter((t) => t.lang === serverLang());

/** A grade de um tema da IA pelo id ("casual-ia-…"), para a partida e para a sala. */
export const gradeTemaIA = (puzzleId: string | undefined) =>
  temaDaGrade(useTemasIA.getState().temas, puzzleId)?.grades.find(
    (g) => g.id === puzzleId,
  );
export const temaDaGradeIA = (puzzleId: string | undefined) =>
  temaDaGrade(useTemasIA.getState().temas, puzzleId);

/** Dia do limite diário, em UTC (o servidor zera o contador nessa virada). */
export const diaDoLimite = (now = Date.now()) =>
  new Date(now).toISOString().slice(0, 10);

/** Quantas criações ainda cabem hoje, quando o servidor já disse; `undefined` se não sabe. */
export const restantesHoje = (s: Saved, dia = diaDoLimite()) =>
  s.restantes?.dia === dia ? s.restantes.n : undefined;

/** O tema grátis de hoje ainda não foi usado (1 por dia, sem vídeo). */
export const temGratis = (s: Saved, day = today()) => s.gratisUsado !== day;

// ---- Servidor ----
type Backend = (tema: string, l: string) => Promise<TemaResposta>;
let backend: Backend | undefined;
/** Troca a chamada ao servidor (testes e o modo de demonstração do desenvolvimento). */
export function setTemaBackend(b: Backend | undefined) {
  backend = b;
}
/** Modo de demonstração (só no desenvolvimento): `localStorage["wordquest.temaIA.fake"] = "1"`. */
function fake(): Backend | null {
  // Build de teste no celular antes da Function ir ao ar: VITE_TEMA_IA_DEMO=1 liga a demonstração.
  const demoBuild = import.meta.env.VITE_TEMA_IA_DEMO === "1";
  if (!import.meta.env.DEV && !demoBuild) return null;
  try {
    if (!demoBuild && localStorage.getItem("wordquest.temaIA.fake") !== "1")
      return null;
  } catch {
    return null;
  }
  return async (tema) => {
    const { default: palavras } =
      await import("../tests/data/tema-ia-futebol.json");
    await new Promise((r) => setTimeout(r, 4000));
    return {
      tema: tema.toLowerCase().includes("cerveja") ? "Bebidas e festa" : tema,
      aviso: tema.toLowerCase().includes("cerveja")
        ? "Criamos seu tabuleiro com o tema Bebidas e festa!"
        : "",
      palavras: palavras as TemaResposta["palavras"],
    };
  };
}
const firebaseBackend: Backend = async (tema, l) => {
  const [{ getFunctions, httpsCallable }, { firebaseApp }, { firebaseUid }] =
    await Promise.all([
      import("firebase/functions"),
      import("./firebaseApp"),
      import("./firebaseUser"),
    ]);
  await firebaseUid();
  const call = httpsCallable<{ tema: string; lang: string }, TemaResposta>(
    getFunctions(firebaseApp(), "us-central1"),
    "temaIA",
    { timeout: 250_000 },
  );
  return (await call({ tema, lang: l })).data;
};
const callServer: Backend = (tema, l) =>
  (backend ?? fake() ?? firebaseBackend)(tema, l);

const erroDe = (e: unknown): TemaErro => {
  const code = (e as { code?: string })?.code ?? "";
  if (code.endsWith("resource-exhausted")) return "limite";
  // App Check recusou (ou o login não veio): o servidor não confirmou que é o jogo verdadeiro.
  if (code.endsWith("unauthenticated")) return "verificacao";
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return "offline";
  return "falha";
};

/** Deixa a tela mostrar "Criando…" antes da montagem (que trava a tela por um instante). */
const nextFrame = () => new Promise((r) => setTimeout(r, 30));

/**
 * Cria um tema novo: cobra (ou usa o grátis do vídeo), chama o servidor, monta a primeira grade e
 * guarda. Devolve o resultado; o estado `criacao` acompanha para as telas.
 */
export async function criarTema(
  texto: string,
  size: TemaIASize,
): Promise<Criacao> {
  const pedido = limparTema(texto);
  const atual = useTemasIA.getState();
  if (atual.criacao?.status === "criando") return atual.criacao;
  const gratis = temGratis(atual);
  const player = usePlayer.getState();
  if (!gratis && player.player.coins < TEMA_IA_PRICE)
    throw new Error("sem moedas");
  if (!gratis) {
    coinSource("tema_ia");
    player.update((p) => ({ ...p, coins: p.coins - TEMA_IA_PRICE }));
  }
  const refund = () => {
    if (gratis) return;
    coinSource("tema_ia");
    usePlayer
      .getState()
      .update((p) => ({ ...p, coins: p.coins + TEMA_IA_PRICE }));
  };
  useTemasIA.setState({
    criacao: { status: "criando", pedido, size, gratis, at: Date.now() },
  });
  // Nome do tema no Analytics (dimensão "theme"; o GA4 aceita até 100 caracteres).
  const theme = pedido.toLocaleLowerCase().slice(0, 100);
  track("tema_ia_start", { size, free: gratis ? 1 : 0, theme });
  const fail = (erro: TemaErro): Criacao => {
    refund();
    const c: Criacao = { status: "erro", pedido, size, gratis, erro };
    useTemasIA.setState({ criacao: c });
    track("tema_ia_failed", { reason: erro, theme });
    return c;
  };
  let resposta: TemaResposta;
  try {
    resposta = await callServer(pedido, serverLang());
  } catch (e) {
    const erro = erroDe(e);
    if (erro === "limite")
      setSaved(() => ({ restantes: { dia: diaDoLimite(), n: 0 } }));
    return fail(erro);
  }
  if (typeof resposta.restantes === "number")
    setSaved(() => ({
      restantes: { dia: diaDoLimite(), n: resposta.restantes! },
    }));
  await nextFrame();
  const tema: TemaIA = {
    id: novoTemaId(resposta.tema || pedido),
    nome: resposta.tema || pedido,
    pedido,
    aviso: resposta.aviso,
    lang: serverLang(),
    palavras: resposta.palavras,
    ...(Array.isArray(resposta.banco) && {
      banco: resposta.banco.filter((w) => typeof w === "string").slice(0, 400),
    }),
    criadoEm: Date.now(),
    grades: [],
  };
  const banco = await carregarBanco(tema.lang);
  const r = novaGrade(
    tema,
    size,
    Date.now() >>> 0,
    TRIES,
    bancoDoTema(banco, tema.banco),
  );
  if (!r) return fail("grade");
  setSaved((s) => ({
    temas: [r.tema, ...s.temas].slice(0, MAX_TEMAS),
    ...(gratis && { gratisUsado: today() }),
    criacao: {
      status: "pronto",
      temaId: r.tema.id,
      gradeId: r.grade.id,
      visto: false,
    },
  }));
  track("tema_ia_ready", {
    theme,
    size,
    free: gratis ? 1 : 0,
    adapted: resposta.aviso ? 1 : 0,
    words: resposta.palavras.length,
  });
  return useTemasIA.getState().criacao!;
}

/** O aviso do recurso na tela inicial não volta (o jogador abriu a tela ou fechou o aviso). */
export function marcarHomeVisto() {
  if (!useTemasIA.getState().homeVisto) setSaved(() => ({ homeVisto: true }));
}

/** O jogador já viu o aviso de pronto (ou fechou o erro). */
export function limparCriacao() {
  useTemasIA.setState({ criacao: undefined });
}
export function marcarVisto() {
  const c = useTemasIA.getState().criacao;
  if (c?.status === "pronto")
    useTemasIA.setState({ criacao: { ...c, visto: true } });
}

/**
 * Grade para jogar o tema: a recém-criada que ainda não foi jogada, ou uma nova (de graça). Conta a
 * partida. `null` se a lista não render grade no tamanho.
 */
export function gradeParaJogar(
  temaId: string,
  size: TemaIASize,
  nova = true,
): string | null {
  const s = useTemasIA.getState();
  const tema = s.temas.find((t) => t.id === temaId);
  if (!tema) return null;
  let id: string | undefined;
  let temas = s.temas;
  const primeira = tema.grades[0];
  if (!nova && primeira) id = primeira.id;
  else {
    const r = novaGrade(
      tema,
      size,
      Date.now() >>> 0,
      TRIES,
      bancoDoTema(bancos[tema.lang], tema.banco),
    );
    if (!r) return null;
    id = r.grade.id;
    temas = s.temas.map((t) => (t.id === temaId ? r.tema : t));
  }
  setSaved((st) => ({
    temas,
    partidas: { ...st.partidas, [temaId]: (st.partidas[temaId] ?? 0) + 1 },
  }));
  return id;
}

export function apagarTema(temaId: string) {
  setSaved((s) => {
    const partidas = { ...s.partidas };
    delete partidas[temaId];
    return { temas: s.temas.filter((t) => t.id !== temaId), partidas };
  });
}

/** A nota que o jogador já deu a este tema (`undefined`: ainda não deu). */
export const notaDoTema = (s: Saved, temaId: string) => s.notas?.[temaId];

/**
 * Nota do jogador ao tabuleiro do tema (1 a 5 estrelas), pedida no fim da partida: fica no aparelho
 * (para não pedir de novo), vai para o Analytics e para `temaIA/notas` (com as palavras da grade,
 * para revisar os temas com nota baixa). Falha de rede não atrapalha o jogador.
 */
export async function avaliarTema(
  tema: TemaIA,
  nota: number,
  puzzleId?: string,
) {
  const n = Math.min(5, Math.max(1, Math.round(nota)));
  setSaved((st) => ({ notas: { ...st.notas, [tema.id]: n } }));
  track("tema_ia_rated", {
    stars: n,
    theme: tema.pedido.toLocaleLowerCase().slice(0, 100),
  });
  if (fake()) return;
  try {
    const [
      { getDatabase, push, ref, serverTimestamp, set },
      { firebaseApp },
      { firebaseUid },
    ] = await Promise.all([
      import("firebase/database"),
      import("./firebaseApp"),
      import("./firebaseUser"),
    ]);
    const uid = await firebaseUid();
    const grade = tema.grades.find((g) => g.id === puzzleId);
    const node = push(ref(getDatabase(firebaseApp()), `temaIA/notas/${uid}`));
    await set(node, {
      tema: tema.nome.slice(0, 60),
      pedido: tema.pedido.slice(0, 60),
      nota: n,
      ...(grade && {
        puzzleId: grade.id.slice(0, 80),
        palavras: grade.words
          .map((w) => `${w.answer}=${w.clue}`)
          .join("; ")
          .slice(0, 400),
      }),
      lang: tema.lang,
      at: serverTimestamp(),
    });
  } catch {
    /* Sem rede ou sem Firebase: a nota fica no Analytics e no aparelho. */
  }
}

export type Motivo = "errada" | "impropria" | "outro";
/** Denúncia de um tema (exigida pela Play para conteúdo feito por IA): vai para `temaIA/denuncias`. */
export async function denunciarTema(
  tema: TemaIA,
  motivo: Motivo,
  texto: string,
  puzzleId?: string,
) {
  track("tema_ia_report", { reason: motivo });
  if (fake()) return;
  const [
    { getDatabase, push, ref, serverTimestamp, set },
    { firebaseApp },
    { firebaseUid },
  ] = await Promise.all([
    import("firebase/database"),
    import("./firebaseApp"),
    import("./firebaseUser"),
  ]);
  const uid = await firebaseUid();
  const grade = tema.grades.find((g) => g.id === puzzleId) ?? tema.grades[0];
  const node = push(ref(getDatabase(firebaseApp()), `temaIA/denuncias/${uid}`));
  await set(node, {
    tema: tema.nome.slice(0, 60),
    pedido: tema.pedido.slice(0, 60),
    motivo,
    ...(texto.trim() && { texto: texto.trim().slice(0, 300) }),
    ...(grade && {
      puzzleId: grade.id.slice(0, 80),
      palavras: grade.words
        .map((w) => `${w.answer}=${w.clue}`)
        .join("; ")
        .slice(0, 400),
    }),
    lang: tema.lang,
    at: serverTimestamp(),
  });
}
