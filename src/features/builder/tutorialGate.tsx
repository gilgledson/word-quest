/**
 * Primeira vez no Construtor: antes de qualquer partida (Aventura, Casual, solo ou busca online), o
 * jogador passa pelo tutorial. Ao terminar (ou pular), segue para onde ia (`?depois=`).
 * Não desvia quem abre um duelo online já criado (um amigo pode estar esperando).
 */
import { Navigate, useLocation } from "react-router-dom";
import { usePlayer } from "../../stores/player";
import { gamePath } from "./localGames";

export const TUTORIAL_PATH = gamePath("tutorial");

/** Elemento de redirecionamento para o tutorial, ou null se o jogador já o fez. */
export function useTutorialGate(extra?: Record<string, string>) {
  const done = usePlayer((s) => !!s.player.builderTutorialDone);
  const { pathname, search } = useLocation();
  if (done) return null;
  const params = new URLSearchParams(search);
  for (const [k, v] of Object.entries(extra ?? {})) params.set(k, v);
  const back = params.toString() ? `${pathname}?${params}` : pathname;
  return (
    <Navigate
      to={`${TUTORIAL_PATH}?depois=${encodeURIComponent(back)}`}
      replace
    />
  );
}

/** Destino guardado no tutorial (só caminhos do próprio app). */
export function afterTutorial(search: string): string {
  const next = new URLSearchParams(search).get("depois") ?? "";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
