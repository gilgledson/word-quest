import { useCallback, useEffect, useState } from "react";
import type { DawgValidator } from "../../game/builder/dictionary";
import type { BuilderLang } from "../../game/builder/types";
import {
  DictionaryError,
  loadDictionary,
} from "../../services/builderDictionary";
import { usePlayer } from "../../stores/player";

export type DictStatus =
  | { state: "loading"; progress: number }
  | { state: "ready"; dict: DawgValidator }
  | { state: "error"; kind: DictionaryError["kind"] | "other" };

/**
 * Dicionário de um idioma (ou da versão fixa de uma partida em andamento), com progresso do
 * primeiro download, erro e "Tentar novamente".
 */
export function useBuilderDictionary(lang: BuilderLang, version?: string) {
  const [status, setStatus] = useState<DictStatus>({
    state: "loading",
    progress: 0,
  });
  const [attempt, setAttempt] = useState(0);
  const games = usePlayer((s) => s.player.builderGames);
  useEffect(() => {
    let alive = true;
    setStatus({ state: "loading", progress: 0 });
    const keep = Object.values(games ?? {})
      .filter((g) => g.state.status === "playing")
      .map((g) => g.state.dictVersion);
    loadDictionary(lang, {
      version,
      keep,
      onProgress: (p) => alive && setStatus({ state: "loading", progress: p }),
    })
      .then((dict) => alive && setStatus({ state: "ready", dict }))
      .catch(
        (e: unknown) =>
          alive &&
          setStatus({
            state: "error",
            kind: e instanceof DictionaryError ? e.kind : "other",
          }),
      );
    return () => {
      alive = false;
    };
    // `games` só serve para não apagar versões em uso; não recarrega a cada jogada
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, version, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { status, retry };
}
