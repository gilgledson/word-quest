# Eventos enviados ao PostHog

Fonte da verdade: `src/services/analytics/allowlist.ts`. São **80 eventos** com os mesmos nomes do GA4, todos
disparados pelo `track()` que já existia. Qualquer evento fora da lista é descartado antes de sair do
aparelho. O PostHog recebe ainda `$identify` (login com Google) e `$exception` (erros), este último só com
error tracking ligado. Os eventos automáticos do SDK estão bloqueados no `before_send`: pageview,
pageleave, autocapture, `$set`, heatmaps, web vitals e eventos de flags/pesquisas enquanto esses recursos
estiverem desligados.

## Propriedades enviadas em todo evento

| Propriedade                         | Exemplo                                                                                            | Origem                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `platform`                          | `android`, `web`, `crazygames`…                                                                    | `analyticsPlatform()`                   |
| `app_version`                       | `7.18` (Android) ou `web`                                                                          | versão nativa da loja                   |
| `build_version`                     | `7.18.20261222-1451` ou `crazygames-…`                                                             | `__BUNDLE_VERSION__` (pacote ao vivo)   |
| `language`                          | `pt`, `es`, `en`                                                                                   | idioma do jogo                          |
| `layout_category`                   | `mobile_portrait`, `compact_landscape`, `tablet_portrait`, `tablet_landscape`, `desktop_landscape` | `layout.ts` (atualiza ao redimensionar) |
| `orientation`                       | `portrait` / `landscape`                                                                           |                                         |
| `viewport_width`, `viewport_height` | `640`, `360`                                                                                       | arredondados para baixo de 10 em 10 px  |
| `game_mode`                         | `adventure`, `casual`, `daily`, `tower`, `online`, `builder`                                       | tela atual (quando é partida)           |
| `world_id`                          | `1`–`10`                                                                                           | fase da Aventura                        |
| `ms_since_ready`                    | `8350`                                                                                             | só nos eventos do funil inicial         |

`$current_url` vai só com a origem (sem caminho nem query). O IP pode ser descartado no projeto, nas
configurações de privacidade.

## Mapa: nome da especificação → evento real

| Especificação                       | Evento enviado                                                                               | Observação                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `game_loaded` / `game_ready`        | `app_ready` (`load_ms`)                                                                      | uma vez por sessão                           |
| `session_started`                   | (automático no PostHog: `$session_id`)                                                       | não há evento a mais                         |
| `tutorial_started`                  | `level_start` com `tutorial=true`, ou `first_autostart`                                      |                                              |
| `tutorial_clue_viewed`              | `tutorial_clue_viewed` (`word_length`)                                                       | **novo**, também no GA4, uma vez por jogador |
| `tutorial_first_letter`             | `tutorial_letter`                                                                            |                                              |
| `tutorial_first_word`               | `tutorial_word_done` / `first_word`                                                          |                                              |
| `tutorial_completed`                | `tutorial_complete`                                                                          |                                              |
| `tutorial_skipped`                  | `tutorial_skipped`                                                                           |                                              |
| `first_match_started`               | `level_start` com `attempt=1` + `first_move`                                                 |                                              |
| `first_rival_turn`                  | `first_rival_turn`                                                                           |                                              |
| `first_match_completed`             | `first_duel_end` (`result`)                                                                  |                                              |
| `first_match_abandoned`             | `first_duel_quit` / `match_abandon`                                                          |                                              |
| `second_match_started`              | `second_duel_started`                                                                        |                                              |
| `match_started` / `match_completed` | `duel_start` / `duel_end`                                                                    | modos em `game_mode`                         |
| `match_abandoned`                   | `level_quit`, `match_abandon`                                                                |                                              |
| `hint_used`                         | `hint_used`, `hint_no_coins`                                                                 | custo em moedas do jogo                      |
| `reward_claimed`                    | `daily_reward_claimed`, `book_reward_claimed`, `lucky_chest_opened`                          |                                              |
| `rewarded_ad_*`                     | `rewarded_offer_shown`, `_started`, `_earned`, `_failed`, `_unavailable`                     | sem receita                                  |
| `purchase_*`                        | `coins_purchase_start` / `_cancel` / `_fail`, `coins_purchased`, `plus_*`, `noads_purchased` | só o produto, sem valor                      |
| `d1_return`                         | `d1_open`, `second_day_duel`                                                                 |                                              |
| `login` / `logout` / troca          | `google_link_ok`, `google_signout`, `account_switched`                                       | junto com identify/reset                     |
| `error`                             | `$exception`                                                                                 | ver README §5                                |

## Volume medido no GA4 (28 dias: 24/11 a 21/12/2026)

- Total da propriedade: **393.973 eventos**, 3.192 usuários, 250 nomes de evento.
- Os 80 eventos da lista somaram **166.755** nas 106 maiores linhas do relatório (98% do volume). Os 34
  eventos da lista que não aparecem ali somam, no máximo, 7.878 (a diferença até o total).
- Isso dá **cerca de 181 mil eventos por mês**, com teto de ~190 mil: **18–19% da cota grátis** de 1 milhão.
- Ficaram **fora**, de propósito, `stuck_nudge_shown` (59.903) e `assist_followed` (30.763): 23% do volume do
  GA4 só em avisos de ajuda dentro da partida. Continuam no GA4.
- Maiores da lista: `screen_view` 56.357 (34% do PostHog), `duel_start` 16.878, `duel_end` 12.792,
  `level_start` 12.775, `app_ready` 9.579, `rewarded_offer_shown` 8.800, `rewarded_unavailable` 8.515.
  Se precisar cortar mais, `screen_view` é o primeiro candidato: os funis usam os eventos de negócio.

O GA4 conta eventos depois do próprio filtro de robôs. No PostHog, robôs com navegador automatizado são
barrados pelo SDK, e o volume tende a ficar um pouco abaixo.
