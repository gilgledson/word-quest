/**
 * Eventos do jogo na telemetria da Playgama (`bridge.analytics.send`), só no build deles.
 *
 * O jogo já mede tudo por `track()` (GA4 no app e no site); na Playgama o GA4 é proibido e nada
 * saía. Aqui os poucos eventos que explicam onde o jogador para viram os nomes do guia da Playgama:
 *
 * - `tutorial_step` (started, clue_ok, first_letter, first_word, free_word) → `tutorial_completed` | `tutorial_skipped`
 * - `level_started` → `level_completed` | `level_failed` | `level_abandoned`
 * - `page_opened`: como a página abriu (F5 ou nova) e quantas aberturas houve no último minuto.
 * - `player_left`: a aba foi escondida ou fechada; diz a tela e, no meio de uma partida, qual e onde.
 *   Trocar de aba também conta e o jogador pode voltar: é o último evento da sessão que interessa.
 *
 * Nomes fixos e valores limitados; a fase vai nos dados (`step_id`, `step_index`), nunca no nome.
 * Sessão, tempo de jogo, `game_ready` e anúncios o Bridge já mede sozinho: não repetir aqui.
 */
import { isPlaygama } from "./platform";

type Data = Record<string, string | number | boolean>;
type Event = [name: string, data: Data];

/** Fica só com os campos que existem (o Bridge aceita texto, número e sim/não). */
function clean(data: Record<string, unknown>): Data {
  const out: Data = {};
  for (const [key, value] of Object.entries(data))
    if (["string", "number", "boolean"].includes(typeof value))
      out[key] = value as string | number | boolean;
  return out;
}

/** Qual partida: a fase da Aventura e o andar da Torre têm número; os outros modos, só o nome. */
function step(mode: unknown, index?: unknown) {
  return typeof index === "number"
    ? { mode, step_id: `${mode}_${index}`, step_index: index }
    : { mode, step_id: mode };
}

function ended(result: unknown, data: Record<string, unknown>): Event {
  return result === "loss" || result === "draw"
    ? ["level_failed", clean({ ...data, reason: result })]
    : ["level_completed", clean(data)];
}

const tutorialStep = (id: string, index: number, extra: Data = {}): Event => [
  "tutorial_step",
  { step_id: id, step_index: index, ...extra },
];

/** Evento do jogo → eventos da Playgama (nenhum quando ele não interessa ao funil). */
export function playgamaEvents(
  name: string,
  p: Record<string, unknown>,
): Event[] {
  const score = { score_player: p.score_player, score_rival: p.score_rival };
  switch (name) {
    // Aventura: `level_start` tem fase e tentativa. Os outros modos só têm o `duel_start`.
    case "level_start": {
      const started: Event = [
        "level_started",
        clean({
          ...step("aventura", p.level_number),
          attempt: p.attempt,
          bot_level: p.bot_level,
          tutorial: p.tutorial === true,
        }),
      ];
      return p.tutorial === true
        ? [tutorialStep("started", 0), started]
        : [started];
    }
    case "duel_start":
      return p.mode === "aventura" || p.mode === "torre"
        ? []
        : [
            [
              "level_started",
              clean({ ...step(p.mode), bot_level: p.bot_level }),
            ],
          ];
    case "tower_start":
      return [
        [
          "level_started",
          clean({
            ...step("torre", p.floor),
            attempt: p.attempt,
            bot_level: p.bot_level,
          }),
        ],
      ];
    case "duel_end":
      return p.mode === "torre"
        ? []
        : [
            ended(p.result, {
              ...step(p.mode, p.level_number),
              attempt: p.attempt,
              bot_level: p.level,
              duration_sec: p.duration_s,
              ...score,
            }),
          ];
    case "tower_end":
      return [
        ended(p.result, {
          ...step("torre", p.floor),
          attempt: p.attempt,
          duration_sec: p.duration_s,
        }),
      ];
    case "builder_start":
      return [["level_started", clean(step(`construtor_${p.kind}`))]];
    case "builder_end":
      return [
        ended(p.outcome, {
          ...step(`construtor_${p.game_kind}`),
          score_player: p.score,
        }),
      ];
    // Saiu da fase da Aventura pela navegação do jogo, sem terminar.
    case "level_quit":
      return [
        [
          "level_abandoned",
          clean({
            ...step("aventura", p.level_number),
            attempt: p.attempt,
            round: p.round,
            duration_sec: p.duration_s,
            ...score,
          }),
        ],
      ];
    // Passou do balão da pista: pelo botão ou tocando direto uma letra. Mesmo índice do início
    // (0): fica entre `started` e `first_letter` sem renumerar o funil que já está no ar.
    case "tutorial_clue_ok":
      return [tutorialStep("clue_ok", 0, clean({ via: p.via }))];
    // `via`: como a 1ª letra entrou (rack = banco, cell = casa do tabuleiro, key = teclado).
    case "tutorial_letter":
      return [tutorialStep("first_letter", 1, clean({ via: p.via }))];
    case "tutorial_word_done":
      return [tutorialStep("first_word", 2)];
    // Forma de jogar da partida (teclado, toque, arrasto ou casa do tabuleiro), uma vez por partida.
    case "input_method":
      return [
        [
          "input_method",
          clean({
            input: p.input,
            pointer: p.pointer,
            letters: p.letters,
            key_letters: p.key_letters,
            mode: p.mode,
            finished: p.finished,
          }),
        ],
      ];
    case "tutorial_complete":
      return [["tutorial_completed", {}]];
    case "tutorial_skipped":
      return [
        [
          "tutorial_skipped",
          clean({ step_id: p.step, letters_placed: p.letters_placed }),
        ],
      ];
    // Guia livre do resto do primeiro duelo: cada palavra inteira confirmada com ele na tela (a
    // primeira é a 3ª palavra da partida) e quem o ocultou. Índice 3: depois de `first_word` (2).
    case "guide_word_done":
      return [tutorialStep("free_word", 3)];
    case "guide_hidden":
      return [
        [
          "tutorial_skipped",
          clean({ step_id: "free_guide", letters_placed: p.letters_placed }),
        ],
      ];
    // Abertura da página: F5 (`reload`) ou página nova (`navigate`) e aberturas no último minuto.
    case "app_ready":
      return [
        [
          "page_opened",
          clean({
            nav: p.nav,
            quick_loads: p.quick,
            gap_sec: p.gap_s,
            framed: p.framed,
            frame_w: p.vw,
            frame_h: p.vh,
            game_lang: p.game_lang,
            platform_lang: p.platform_lang,
          }),
        ],
      ];
    case "app_hidden":
      return [
        [
          "player_left",
          clean({
            screen: p.screen,
            screen_sec: p.screen_s,
            in_match: p.in_match,
            ...(p.in_match
              ? {
                  ...step(p.mode, p.level_number),
                  round: p.round,
                  letters_placed: p.letters,
                  duration_sec: p.duration_s,
                  losing: p.losing,
                  first_duel: p.tutorial,
                  ...score,
                }
              : {}),
          }),
        ],
      ];
    default:
      return [];
  }
}

interface AnalyticsBridge {
  analytics?: { send(name: string, data?: Data): void };
}

/** Manda o evento do jogo para a Playgama. Fora do build deles, ou sem o SDK, não faz nada. */
export function sendPlaygamaEvents(name: string, params: Data) {
  if (!isPlaygama()) return;
  const events = playgamaEvents(name, params);
  // Sem evento, nem toca no Bridge: ler `analytics` antes de ele iniciar vira erro no painel deles.
  if (!events.length) return;
  try {
    const { analytics } =
      (globalThis as unknown as { bridge?: AnalyticsBridge }).bridge ?? {};
    for (const [event, data] of events) analytics?.send(event, data);
  } catch {
    /* Medição é opcional. */
  }
}
