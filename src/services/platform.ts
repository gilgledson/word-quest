/**
 * Destino do build da web (plano: docs/planos/crazygames.md). `web` é o site e o app Android;
 * `crazygames` é a versão do portal CrazyGames (`npm run build:crazygames`, `VITE_PLATFORM=crazygames`).
 *
 * No portal o jogo roda dentro de um iframe deles e segue as regras da plataforma: sem links para
 * fora (Play, site), sem login externo (Google), sem compras, sem anúncios que não sejam do SDK
 * deles, sem conteúdo gerado por usuário sem moderação e sem pedir os avisos do navegador. Tudo
 * que muda por causa disso pergunta aqui, num lugar só.
 */
export type Platform = "web" | "crazygames";

export function platform(): Platform {
  return import.meta.env.VITE_PLATFORM === "crazygames" ? "crazygames" : "web";
}

/** Versão do portal CrazyGames. */
export const isCrazyGames = () => platform() === "crazygames";

/**
 * `url(...)` para pôr numa variável de CSS (`--board-frame`). No portal, o caminho relativo
 * ("./art/...") viraria relativo ao arquivo CSS que usa a variável; lá vai o endereço completo.
 */
export function cssUrl(src: string) {
  if (isCrazyGames() && src.startsWith("./") && typeof document !== "undefined")
    return `url(${new URL(src, document.baseURI).href})`;
  return `url(${src})`;
}

/** Política de privacidade (o portal pede um aviso para quem coleta dados além do SDK deles). */
export const PRIVACY_URL = "https://wordquest.com.br/privacidade/";
