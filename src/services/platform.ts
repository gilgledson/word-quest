/**
 * Destino do build da web (plano: docs/planos/crazygames.md). `web` é o site e o app Android;
 * `crazygames` é a versão do portal CrazyGames (`npm run build:crazygames`, `VITE_PLATFORM=crazygames`).
 *
 * No portal o jogo roda dentro de um iframe deles e segue as regras da plataforma: sem links para
 * fora (Play, site), sem login externo (Google), sem compras, sem anúncios que não sejam do SDK
 * deles, sem conteúdo gerado por usuário sem moderação e sem pedir os avisos do navegador. Tudo
 * que muda por causa disso pergunta aqui, num lugar só.
 */
export type Platform =
  | "web"
  | "crazygames"
  | "gamedistribution"
  | "gamemonetize"
  | "playgama"
  | "gamepix"
  | "y8"
  | "playkovo"
  | "minijuegos";

export function platform(): Platform {
  const p = import.meta.env.VITE_PLATFORM;
  return p === "crazygames" ||
    p === "gamedistribution" ||
    p === "gamemonetize" ||
    p === "playgama" ||
    p === "gamepix" ||
    p === "y8" ||
    p === "playkovo" ||
    p === "minijuegos"
    ? p
    : "web";
}

/** Versão do portal CrazyGames. */
export const isCrazyGames = () => platform() === "crazygames";
/**
 * Versão da GameDistribution (`npm run build:gamedistribution`; plano:
 * docs/planos/gamedistribution-envio.md): distribui o jogo para os sites parceiros deles.
 */
export const isGameDistribution = () => platform() === "gamedistribution";
/** Versão da GameMonetize (`npm run build:gamemonetize`), mesmo modelo da GameDistribution. */
export const isGameMonetize = () => platform() === "gamemonetize";
/**
 * Versão da Playgama (`npm run build:playgama`): usa o Playgama Bridge (src/services/playgama.ts)
 * para anúncios, pausa/som, idioma e para GUARDAR O PROGRESSO (a Playgama não aceita IndexedDB).
 */
export const isPlaygama = () => platform() === "playgama";
/**
 * Versão da GamePix (`npm run build:gamepix`): usa o SDK da GamePix (src/services/gamepix.ts) para
 * anúncios, pausa/som, idioma e carregamento; o progresso fica no localStorage, que o SDK sincroniza.
 */
export const isGamePix = () => platform() === "gamepix";
/**
 * Versão da Y8 (`npm run build:y8`): usa o SDK da Y8 (src/services/y8.ts) para anúncios, idioma e
 * pausa; o progresso fica no aparelho (IndexedDB), como no site.
 */
export const isY8 = () => platform() === "y8";
/**
 * Versão do PlayKovo (`npm run build:playkovo`): usa o SDK do PlayKovo (src/services/playkovo.ts)
 * para anúncio comum, vídeo premiado, pausa/som e carregamento; o progresso fica no aparelho
 * (IndexedDB), como no site.
 */
export const isPlayKovo = () => platform() === "playkovo";
/**
 * Versão do Minijuegos/Miniplay (`npm run build:minijuegos`): usa a API "LeChuck" deles
 * (src/services/minijuegos.ts) para idioma e anúncio entre partidas. Não é portal fechado: eles
 * aceitam jogo com servidor próprio, então duelo ao vivo, liga e ranking seguem ligados.
 */
export const isMinijuegos = () => platform() === "minijuegos";
/**
 * Portal fechado (Playgama, GamePix, Y8, PlayKovo): nada de servidor, SDK ou medição de fora. Duelo ao vivo, liga,
 * ranking, amigos e GA4 ficam desligados; o conteúdo e os dicionários vão dentro do pacote.
 */
export const isSealedPortal = () =>
  isPlaygama() || isGamePix() || isY8() || isPlayKovo();
/**
 * Qualquer portal (CrazyGames, GameDistribution, GameMonetize, Playgama): o jogo roda no iframe de outro site e segue as
 * mesmas regras (sem links para fora, login externo, compras, anúncios de terceiros, avisos do
 * navegador nem conteúdo gerado por IA sem moderação).
 */
export const isPortal = () => platform() !== "web";

/**
 * `url(...)` para pôr numa variável de CSS (`--board-frame`). No portal, o caminho relativo
 * ("./art/...") viraria relativo ao arquivo CSS que usa a variável; lá vai o endereço completo.
 */
export function cssUrl(src: string) {
  if (isPortal() && src.startsWith("./") && typeof document !== "undefined")
    return `url(${new URL(src, document.baseURI).href})`;
  return `url(${src})`;
}

/** Política de privacidade (o portal pede um aviso para quem coleta dados além do SDK deles). */
export const PRIVACY_URL = "https://wordquest.com.br/privacidade/";
