# Painéis (dashboards) sugeridos

Criar à mão no PostHog depois da ativação, ou pedir a um agente pelo MCP (com escrita liberada só para
isso). Nenhum painel foi criado: o projeto ainda não existe.

Filtro padrão de todos: `platform` (Android × web × portais), `build_version`, `language`, `layout_category`.

## 1. Primeira experiência (o mais importante para o D1)

Funil (insight Funnels, janela de 30 min, ordem estrita, por pessoa):
`app_ready` → `level_start` (tutorial=true) → `tutorial_clue_viewed` → `tutorial_letter` →
`tutorial_word_done` → `tutorial_complete` → `first_rival_turn` → `first_duel_end` → `second_duel_started`.

- Quebrar por `layout_category` e `platform`: mostra se o celular deitado ou a janela pequena do portal
  perde mais gente.
- Tempo entre passos: a mediana de `ms_since_ready` em cada passo.

```sql
-- Mediana de segundos até cada marco, por plataforma (HogQL)
SELECT event, properties.platform AS plataforma,
       quantile(0.5)(toFloat(properties.ms_since_ready)) / 1000 AS mediana_s,
       count() AS n
FROM events
WHERE event IN ('first_autostart','tutorial_letter','tutorial_word_done','tutorial_complete',
                'first_rival_turn','first_duel_end')
  AND timestamp > now() - INTERVAL 14 DAY
GROUP BY event, plataforma
ORDER BY plataforma, mediana_s
```

## 2. Retenção

- Insight Retention: evento inicial `app_ready` (primeira vez), retorno `app_ready`, D1/D7/D30.
- Coorte "terminou o 1º duelo" × "não terminou": retenção D1 de cada uma.
- Robôs da Play: excluir sessões com `$os` Android e sem `$geoip_city_name`, como no GA4 (ver memória
  robos-play-ga4).

## 3. Partidas

- `duel_start`, `duel_end` e `match_abandon` por `game_mode` (linhas por dia).
- Taxa de abandono = `match_abandon` / `duel_start` por `game_mode` e `layout_category`.
- Duração: média de `duration_s` em `duel_end`.

## 4. Monetização (sem receita)

- `rewarded_offer_shown` → `rewarded_started` → `rewarded_earned`, e `rewarded_unavailable` por `reason`.
- Compras: funil `coins_packs_open` → `coins_purchase_start` → `coins_purchased`, e cancelamentos.
  Receita continua na Play Console e no AdMob.

## 5. Erros

- Error tracking: problemas agrupados por mensagem, com filtro `build_version` (achar o pacote ao vivo que
  trouxe o erro).
- Taxa de sessões com erro = sessões com `$exception` / sessões com `app_ready`.
- `ResourceLoadError` por `build_version`: arquivo do jogo que não chegou (troca de pacote, cache).

## 6. Layout e plataforma

- `app_ready` por `layout_category` × `platform` (quantos jogam em cada formato).
- Funil do painel 1 com `layout_category` como quebra.

## PostHog × GA4 × GameAnalytics: por que os números não batem

|               | GA4                               | PostHog                                               | GameAnalytics (portais)      |
| ------------- | --------------------------------- | ----------------------------------------------------- | ---------------------------- |
| Usuário       | `user_pseudo_id` do Firebase/gtag | ID anônimo do PostHog; com Google, o pseudônimo `p_…` | ID do SDK do GA (por portal) |
| Robôs         | filtro do Google                  | filtro do SDK (navegador automatizado)                | sem filtro                   |
| Eventos       | todos (~250)                      | 80 da lista                                           | os do SDK do portal          |
| Consentimento | regra de hoje                     | só com a regra definida                               | do portal                    |
| Sessão        | 30 min sem engajamento            | 30 min sem evento                                     | própria                      |

Comparar **taxas** (funil, D1), não contagens absolutas.
