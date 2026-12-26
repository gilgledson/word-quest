import { useEffect, useMemo } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  levelGrid,
  casualGrid,
  casualThemes,
  dailyPuzzle,
  today,
} from "../../data/catalog";
import {
  economy,
  PuzzleEngine,
  type BotLevel,
  type Session,
} from "../../game/crossword-engine";
import { opponentFor } from "../../game/opponents";
import { dailySessionKey } from "../../game/dailyShare";
import { tutorialWord } from "./tutorialPick";
import {
  currentFloor,
  floorSpec,
  parseTowerId,
  towerGrid,
  towerOpponent,
} from "../../game/tower";
import { loadTowerStock, useTowerStock } from "../../data/tower";
import { contentLang } from "../../i18n";
import { usePlayer } from "../../stores/player";
import { gradeTemaIA, temaDaGradeIA } from "../../services/temaIA";
import { TEMA_IA_PREFIX } from "../../game/temaIA";

/** Descobre qual grade e qual oponente a rota pede e retoma (ou cria) a sessão do duelo. */
export function useDuelSetup() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const { player } = usePlayer();
  const stock = useTowerStock((s) => s.stock);
  const daily = id === "daily";
  const date = today();
  // Torre das Palavras: `torre-<andar>-<tentativa>`. Só o andar atual (ou um já vencido) abre.
  const towerAt = parseTowerId(id);
  const tower =
    towerAt && towerAt.floor <= currentFloor(player.tower)
      ? towerAt
      : undefined;
  const towerSeed = player.tower?.seed ?? 0;
  useEffect(() => {
    if (towerAt) void loadTowerStock(contentLang());
  }, [!!towerAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // A torre não tem estrelas nem progresso de fase: no resto da partida conta como o casual.
  const casual = !daily && (!!id?.startsWith("casual-") || !!towerAt);
  // A grade da torre é montada a partir do estoque: guardada para a mesma partida (sem isso o motor
  // e a sessão nova seriam refeitos a cada render).
  const floor = tower?.floor;
  const attempt = tower?.attempt ?? 0;
  const towerPuzzle = useMemo(
    () =>
      floor && stock ? towerGrid(stock, floor, attempt, towerSeed) : undefined,
    [stock, floor, attempt, towerSeed],
  );
  const puzzle = daily
    ? dailyPuzzle(date)
    : tower
      ? towerPuzzle
      : casual
        ? (casualGrid(id) ?? gradeTemaIA(id))
        : levelGrid(id, player.variants?.[id ?? ""]);
  const backTo = daily
    ? "/daily"
    : towerAt
      ? "/torre"
      : id?.startsWith(TEMA_IA_PREFIX)
        ? "/casual/tema"
        : casual
          ? "/casual"
          : // O mapa das fases saiu: a Aventura volta para a tela inicial (o cartão do mundo).
            "/";
  // Tema da IA (Crie seu tema): o nome é o do tema criado; as grades são as guardadas no aparelho.
  const temaIA = casual ? temaDaGradeIA(puzzle?.id) : undefined;
  const theme = casual
    ? (casualThemes.find((t) => t.puzzles.some((p) => p.id === puzzle?.id)) ??
      (temaIA && { id: temaIA.id, nome: temaIA.nome, puzzles: temaIA.grades }))
    : undefined;
  // Quem enfrenta: a fase fixa o oponente (chefe na última do mundo); casual e diário sorteiam.
  // O parâmetro `vs` da URL força um oponente (ou nível); o app nunca o gera na campanha.
  const assigned = tower
    ? towerOpponent(tower.floor, tower.attempt, towerSeed)
    : puzzle
      ? opponentFor({
          puzzleId: puzzle.id,
          number: puzzle.number,
          mode: daily ? "daily" : casual ? "casual" : "campaign",
          date,
          override: search.get("vs"),
        })
      : undefined;
  const botLevel: BotLevel = assigned?.level ?? "medio";
  const engine = useMemo(
    () => (puzzle ? new PuzzleEngine(puzzle) : undefined),
    [puzzle],
  );
  const tutorial =
    !player.tutorialDone && !daily && !casual && puzzle?.number === 1;
  const guidedWord = useMemo(
    () => (tutorial && puzzle ? tutorialWord(puzzle) : undefined),
    [tutorial, puzzle],
  );
  // Desafio do dia: uma partida por dia. Se já existe a de hoje (com qualquer rival, por exemplo
  // depois de trocar ?vs=), é ela que abre, e não uma partida nova com a mesma grade.
  const sessionKey = daily
    ? (dailySessionKey(player.sessions, date) ?? `daily:${date}:${botLevel}`)
    : `vs:${puzzle?.id}:${botLevel}`;
  const stored = player.sessions[sessionKey];
  // Não dá para retomar: sessões de antes do duelo/confirmar e sessões gravadas numa versão antiga
  // da grade (a fase foi gerada de novo e as letras salvas não batem mais com a solução).
  const resumable =
    !!engine &&
    !!stored?.owners &&
    !!stored.botRack &&
    !!stored.versus &&
    fitsGrid(engine, stored);
  const fresh =
    engine && !resumable
      ? engine.start(
          sessionKey,
          botLevel,
          { style: assigned?.style, opponent: assigned?.id },
          // Tutorial da fase 1: a partida nova começa com as letras exatas da palavra guiada.
          tutorial ? guidedWord : undefined,
        )
      : undefined;
  // O primeiro duelo é curto (poucas rodadas, para a primeira vitória vir logo), e as fases 2 a 4
  // também: a curva do começo da Aventura (ver `economy.campaignRounds`).
  const rounds = tutorial
    ? economy.firstDuelRounds
    : tower
      ? floorSpec(tower.floor).rounds
      : !daily && !casual && puzzle
        ? economy.campaignRounds[puzzle.number]
        : undefined;
  const session: Session | undefined = resumable
    ? stored
    : fresh && rounds
      ? { ...fresh, versus: { ...fresh.versus, rounds } }
      : fresh;
  return {
    daily,
    casual,
    /** Partida da Torre das Palavras: andar e tentativa. */
    tower,
    /** O estoque da torre ainda está carregando (a tela espera). */
    towerLoading: !!tower && !stock,
    date,
    puzzle,
    backTo,
    theme,
    temaIA,
    botLevel,
    engine,
    sessionKey,
    session,
    /** Palavra que o tutorial da fase 1 guia (só enquanto o tutorial não foi concluído). */
    guidedWord,
  };
}

/**
 * A sessão é desta versão da grade: as peças têm exatamente as letras da solução e as casas
 * ocupadas existem nela, com as confirmadas certas. Uma fase gerada de novo falha aqui.
 */
function fitsGrid(engine: PuzzleEngine, s: Session) {
  const solution = engine.rack.solution;
  const sorted = (letters: string[]) => letters.sort().join("");
  const tiles = Object.values(s.tiles ?? {}).filter((t) => !t.joker);
  return (
    sorted(tiles.map((t) => t.letter)) === sorted(Object.values(solution)) &&
    Object.keys(s.letters).every((k) => k in solution) &&
    s.locked.every((k) => s.letters[k] === solution[k])
  );
}
