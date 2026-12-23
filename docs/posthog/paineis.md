# Painéis (dashboards)

Os 6 painéis pedidos estão definidos em [paineis.json](paineis.json), como consultas nos formatos que a
documentação do endpoint `/query/` mostra (FunnelsQuery, RetentionQuery, HogQLQuery):

| Painel                         | Consultas                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| 1. Funil do tutorial           | funil de 6 passos (30 min), o mesmo por plataforma, mediana de segundos até cada marco |
| 2. Retenção D1 e D7            | retenção diária (8 dias), D1 e D7 por dia de entrada                                   |
| 3. Primeira e segunda partidas | 1ª jogada → 2ª partida (1 dia), resultado da 1ª, desistências por motivo               |
| 4. Erros por versão            | erros e sessões por pacote, taxa de sessões com erro, erros mais comuns                |
| 5. Conversão por layout        | abertura → 2ª partida por `layout_category`, pessoas e abandono por layout             |
| 6. Plataformas autorizadas     | abertura → 2ª partida por `platform`, resumo por plataforma                            |

- `node scripts/posthog-paineis.mjs` confere o arquivo; com `--rodar` executa cada consulta, só leitura
  (ver mcp.md).
- O teste `src/tests/posthog-paineis.test.ts` garante que os painéis só usam eventos e propriedades que o
  jogo manda de fato.
- **Ainda não validadas num projeto real** (não existe). Na primeira execução, corrigir o que o PostHog
  recusar. Depois, com OK do dono, salvar como dashboards pela interface ou pelo MCP (conexão com escrita
  só para isso).
- A API REST de criar dashboards não foi conferida na documentação (as páginas não abriram), por isso não
  há script que cria painéis.

Filtros úteis em todos: `platform`, `build_version`, `language`, `layout_category`.

Notas por painel:

## 1. Primeira experiência (o mais importante para o D1)

Funil (insight Funnels, janela de 30 min, ordem estrita, por pessoa):
`level_start` (tutorial=true) → `tutorial_clue_viewed` → `tutorial_letter` →
`tutorial_word_done` → `tutorial_complete` → `first_rival_turn` → `first_duel_end` → `second_duel_started`.

Não começa em `app_ready`: no primeiro acesso a fase 1 abre sozinha (`first_autostart`) e o
`level_start` sai antes do `app_ready` (visto no Android em 22/12/2026); com `app_ready` como 1º passo o
funil parava no 2º.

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

- Error tracking: problemas agrupados por mensagem, com filtro `app_version` (versão da loja) e
  `build_version` (pacote ao vivo; no app sem atualização ao vivo vem `builtin`). As consultas juntam os
  dois em `pacote` ("7.18 · builtin").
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
