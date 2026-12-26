/**
 * O que pode ir ao PostHog: uma lista curta de eventos de negócio (não os ~250 do GA4) e uma lista
 * de propriedades permitidas. Tudo que não estiver aqui é descartado antes de sair do aparelho.
 * Catálogo comentado: docs/posthog/eventos.md.
 *
 * Nunca vão: senha, token, e-mail, uid original, nome de jogador ou de sala, texto digitado
 * (temas, palavras livres, mensagens), preço em dinheiro ou dado de pagamento.
 */
type Value = string | number | boolean;
export type Props = Record<string, Value>;

/** Eventos de negócio enviados ao PostHog (os mesmos nomes do GA4). */
export const POSTHOG_EVENTS = new Set([
  // Abertura e navegação
  "app_ready",
  "app_hidden",
  "screen_view",
  "language_detected",
  "language_changed",
  // Primeira experiência e tutorial
  "first_autostart",
  "first_home_shown",
  "first_home_play",
  "level_start",
  "tutorial_clue_viewed",
  "tutorial_letter",
  "tutorial_word_done",
  "tutorial_skipped",
  "tutorial_complete",
  "first_move",
  "first_word",
  "first_rival_turn",
  "first_duel_end",
  "first_duel_quit",
  "second_duel_started",
  "second_day_duel",
  "d1_open",
  // Fora: stuck_nudge_shown e assist_followed (54 e 30 por jogador em 28 dias no GA4, 23% do
  // volume): continuam só no GA4.
  // Partidas e modos
  "duel_start",
  "duel_end",
  "level_quit",
  "match_settings_open",
  "match_abandon",
  "match_restart",
  "tower_start",
  "tower_end",
  "builder_start",
  "builder_end",
  "builder_online_end",
  "builder_tutorial_skip",
  "casual_setup",
  "online_search_start",
  "online_search_matched",
  "online_search_error",
  "online_room_created",
  "online_room_joined",
  "online_timeout",
  "daily_rank_submitted",
  "daily_rank_start_failed",
  // Livro, liga, recompensas e sequência
  "book_onboarding_shown",
  "book_first_discovery",
  "book_milestone_reached",
  "book_collection_complete",
  "book_reward_claimed",
  "league_joined",
  "league_result",
  "daily_reward_claimed",
  "lucky_chest_opened",
  "streak_extended",
  "streak_lost",
  // Ajudas e loja (moedas do jogo)
  "hint_used",
  "hint_no_coins",
  "letters_swap",
  "item_bought",
  "item_used",
  // Compras (só identificador do produto e resultado; nada de valor em dinheiro)
  "coins_packs_open",
  "coins_purchase_start",
  "coins_purchase_cancel",
  "coins_purchase_fail",
  "coins_purchased",
  "plus_paywall_shown",
  "plus_purchase_start",
  "plus_purchased",
  "noads_purchased",
  "starter_offer_shown",
  // Anúncios (sem receita: nenhum SDK passa receita ao jogo)
  "rewarded_offer_shown",
  "rewarded_started",
  "rewarded_earned",
  "rewarded_failed",
  "rewarded_unavailable",
  "ad_break_shown",
  "ad_consent_error",
  "mediation_start_error",
  // Conta e avisos
  "google_link_ok",
  "google_signout",
  "account_switched",
  "push_permission",
]);

/**
 * Marcos que acontecem uma vez: o PostHog ignora uma repetição na mesma sessão, mesmo que a tela
 * remonte (StrictMode, reabrir modal). A garantia "uma vez por jogador" continua em game/funnel.
 */
export const ONCE_PER_SESSION = new Set([
  "first_autostart",
  "tutorial_clue_viewed",
  "tutorial_letter",
  "tutorial_word_done",
  "tutorial_skipped",
  "tutorial_complete",
  "first_move",
  "first_word",
  "first_rival_turn",
  "first_duel_end",
  "first_duel_quit",
  "second_duel_started",
  "second_day_duel",
  "d1_open",
  "app_ready",
]);

/** Eventos do funil da primeira experiência: levam o tempo desde a abertura (`ms_since_ready`). */
export const TIMED_EVENTS = new Set([
  "first_autostart",
  "level_start",
  "tutorial_clue_viewed",
  "tutorial_letter",
  "tutorial_word_done",
  "tutorial_skipped",
  "tutorial_complete",
  "first_move",
  "first_word",
  "first_rival_turn",
  "first_duel_end",
  "first_duel_quit",
  "second_duel_started",
]);

/** Propriedades aceitas (do jogo e do contexto). Qualquer outra é descartada. */
export const ALLOWED_PROPS = new Set([
  // contexto (analyticsContext.ts)
  "platform",
  "app_version",
  "build_version",
  "language",
  "layout_category",
  "orientation",
  "viewport_width",
  "viewport_height",
  "game_mode",
  "world_id",
  "ms_since_ready",
  "experiment_variant",
  "tutorial_version",
  "lang",
  // do jogo
  "attempt",
  "away_min",
  "bag_left",
  "board",
  "bot_level",
  "bundle",
  "chest",
  "code",
  "coins",
  "collection",
  "correct",
  "cost",
  "count",
  "day",
  "days_since_first",
  "device_lang",
  "duels",
  "duration_s",
  "empty_cells",
  "end_reason",
  "error",
  "fill_pct",
  "first",
  "floor",
  "free",
  "free_reason",
  "from",
  "game_kind",
  "granted",
  "hints",
  "how",
  "in_match",
  "initial",
  "initial_empty_cells",
  "initial_word_length",
  "item",
  "kind",
  "length",
  "letters",
  "letters_placed",
  "level",
  "level_id",
  "level_number",
  "load_ms",
  "losing",
  "lost",
  "match_source",
  "mine",
  "mode",
  "moved",
  "ms_since_nudge",
  "n",
  "nth",
  "outcome",
  "passed",
  "place",
  "plus",
  "preset",
  /** Preço em MOEDAS do jogo (item_bought, hint_used), nunca dinheiro. */
  "price",
  "product",
  "rank",
  "rank_lang",
  "reason",
  "result",
  "resumed",
  "round",
  "rounds",
  "score",
  "score_player",
  "score_rival",
  "scoreless_turns",
  "screen",
  "screen_class",
  "screen_name",
  "screen_s",
  "size",
  "source",
  "step",
  "steps",
  "swapped",
  "tier",
  "tiles",
  "tiles_used",
  "to",
  "total",
  "trigger",
  "turn_seconds",
  "turns",
  "tutorial",
  "value",
  "via",
  "wait_s",
  "waits",
  "word_length",
  "wrong",
]);

const MAX_TEXT = 64;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
/** Sequência longa de letras/números: token, uid, código de sala, chave. */
const TOKEN = /[A-Za-z0-9_-]{24,}/;
const URL_QUERY = /(https?:\/\/[^\s?#]+)[?#][^\s]*/g;

/**
 * Limpa um texto livre que pode ir a um relatório (mensagem de erro, motivo): tira e-mails,
 * tokens e a parte da URL depois de `?`/`#`, e corta o tamanho.
 */
export function scrubText(text: string, max = MAX_TEXT): string {
  return text
    .replace(URL_QUERY, "$1")
    .replace(new RegExp(EMAIL.source, "g"), "[email]")
    .replace(new RegExp(TOKEN.source, "g"), "[id]")
    .slice(0, max);
}

/** Só as propriedades permitidas, com valores simples e limpos. */
export function sanitizeProps(props: Record<string, unknown>): Props {
  const out: Props = {};
  for (const [key, value] of Object.entries(props)) {
    if (!ALLOWED_PROPS.has(key)) continue;
    if (typeof value === "boolean") out[key] = value;
    else if (typeof value === "number") {
      if (Number.isFinite(value)) out[key] = value;
    } else if (typeof value === "string") {
      if (EMAIL.test(value)) continue;
      out[key] = scrubText(value);
    }
  }
  return out;
}
