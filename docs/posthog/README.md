# PostHog no WordQuest

Integração preparada em 22/12/2026, branch `claude/posthog-ac0fc2`. **Nada coleta em produção** até o dono
definir a regra de coleta, criar o projeto e liberar cada plataforma (ver "Ativação gradual").

Documentos desta pasta:

| Arquivo                                        | Conteúdo                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------- |
| [README.md](README.md)                         | arquitetura, configuração, privacidade, identidade, ativação, riscos    |
| [eventos.md](eventos.md)                       | catálogo de eventos e propriedades, mapa para os nomes da especificação |
| [paineis.md](paineis.md)                       | os 6 dashboards, coortes e definição de cada métrica (HogQL)            |
| [mcp.md](mcp.md)                               | ligar agentes de IA ao MCP oficial, só leitura                          |
| [replay.md](replay.md)                         | piloto de gravação (preparado, desligado)                               |
| [pesquisas.md](pesquisas.md)                   | pesquisas com interface própria (preparadas, desligadas)                |
| [testes.md](testes.md)                         | testes automáticos e como rodar o e2e com a rede simulada               |
| [performance-custos.md](performance-custos.md) | antes × depois, volume mensal estimado, cotas                           |

## 1. Arquitetura

O jogo já tinha uma camada central: todo evento passa por `track()` em `src/services/telemetry.ts`.
O PostHog entrou como mais um destino dela — nenhuma chamada direta ao PostHog fora de
`src/services/analytics/`, e cada evento continua sendo disparado uma vez só.

```
track(nome, params)            ← o jogo chama só isto (como antes)
 ├─ Clarity (marcos do funil, Android)          — inalterado
 ├─ telemetria da Playgama (só build Playgama)  — inalterado
 ├─ GA4 + Crashlytics (Android / web publicada) — inalterado
 └─ PostHog: posthogCapture() ── lista permitida, limpeza, fila ──► SDK (carregado sob demanda)
```

| Arquivo (`src/services/analytics/`) | Papel                                                                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `privacy.ts`                        | **controle central de privacidade**: quais ferramentas rodam em cada build (GA4, Clarity, Playgama, GameAnalytics, PostHog), regra de coleta e consentimento                     |
| `posthogConfig.ts`                  | lê e valida as variáveis `VITE_POSTHOG_*` (token, host, regra, plataformas, recursos)                                                                                            |
| `posthog.ts`                        | fachada leve (vai no pacote principal): decisão, fila em memória, lista permitida, uma vez por sessão, erros com limite                                                          |
| `posthogSdk.ts`                     | o SDK de fato (`posthog-js/dist/module.slim.no-external` + extensões de erros e flags), baixado por `import()` só com a coleta liberada                                          |
| `posthogHost.ts`                    | o que o SDK precisa do jogo (versão, idioma, conta, flags), montado no pacote principal e entregue ao SDK: o chunk do SDK não importa nada do jogo, e a carga inicial não cresce |
| `allowlist.ts`                      | eventos e propriedades permitidos, limpeza de textos                                                                                                                             |
| `analyticsContext.ts`, `layout.ts`  | plataforma, versões, categoria de layout, modo de jogo, mundo                                                                                                                    |
| `identity.ts`                       | pseudônimo da conta, login/logout/troca                                                                                                                                          |
| `flags.ts`                          | feature flags tipadas (desligadas)                                                                                                                                               |
| `replay.ts`, `surveys.ts`           | gravação e pesquisas (preparadas, desligadas)                                                                                                                                    |

Pontos de contato com o resto do jogo (todos pequenos):

- `telemetry.ts`: `track` chama `posthogCapture`; `trackAppReady` marca o início; `trackScreen` informa a tela;
  `reportError(error, source)` manda também ao PostHog; `installErrorReporting` agora também roda na web
  (erros soltos, promessas rejeitadas e arquivos do jogo que não carregaram).
- `main.tsx`: `startPosthog(posthogHost())` depois do `ready` (não bloqueia).
- `ErrorBoundary.tsx`: erro de renderização vai com `source: "render"`.
- `clarity.ts`: pergunta ao `privacy.ts` (mesma regra de antes).
- `PuzzlePage.tsx`: novo marco `tutorial_clue_viewed` (uma vez por jogador, em `milestones` como os outros marcos do funil).
- `content/validate.ts`: chave remota `flags.posthog` (`false` desliga sem publicar app).
- `vite.config.ts`: o service worker não guarda o SDK de antemão (`globIgnores`).

**Não foi usado `@posthog/react`**: nenhum componente precisa de hooks do PostHog; tudo passa pela camada
central, e as flags têm a camada tipada própria.

## 2. Configuração (variáveis de build)

Modelo em [`.env.example`](../../.env.example). Vite lê do ambiente ou de `.env.<modo>.local` (fora do Git).

| Variável                              | Padrão                     | O que faz                                                                                        |
| ------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------ |
| `VITE_POSTHOG_ENABLED`                | vazio (desligado)          | `1` liga a integração neste build                                                                |
| `VITE_POSTHOG_PROJECT_TOKEN`          | vazio                      | token **público** `phc_...` do projeto. `phx_...` (chave pessoal) faz o jogo se recusar a ligar  |
| `VITE_POSTHOG_HOST`                   | `https://eu.i.posthog.com` | PostHog Cloud EU (aceita também `https://us.i.posthog.com`)                                      |
| `VITE_POSTHOG_COLLECTION_RULE`        | `undefined`                | `undefined` = não coleta; `notice` = coleta e respeita a recusa; `opt_in` = só depois de aceitar |
| `VITE_POSTHOG_PLATFORMS`              | `android,web`              | plataformas liberadas; Playgama, GamePix e Y8 nunca, mesmo listadas                              |
| `VITE_POSTHOG_ERROR_TRACKING_ENABLED` | desligado                  | erros técnicos (`$exception`)                                                                    |
| `VITE_POSTHOG_FEATURE_FLAGS_ENABLED`  | desligado                  | pede flags ao servidor (`/flags`)                                                                |
| `VITE_POSTHOG_REPLAY_ENABLED`         | desligado                  | reservado ao piloto (o pacote atual nem traz o gravador)                                         |
| `VITE_POSTHOG_SURVEYS_ENABLED`        | desligado                  | reservado às pesquisas                                                                           |
| `VITE_POSTHOG_ALLOW_LOCAL`            | desligado                  | só em build de teste: aceita localhost                                                           |

Chaves que **nunca** vão para o jogo nem para o Git: Personal API key (`phx_...`, para source maps, API e
MCP) e o Project ID. Ficam no CI (segredo do GitHub) ou na máquina de quem analisa.

**Portais fechados:** não defina `VITE_POSTHOG_*` ao gerar Playgama, GamePix e Y8. Mesmo que defina, o
código barra (`sealed_portal`) e o pacote não leva o SDK (o `import()` é removido no build).

### Opções do SDK (conferidas nos tipos do posthog-js 1.467.6)

`posthogSdk.ts → posthogOptions()`: `defaults: "2026-08-30"`, `disable_external_dependency_loading: true`,
`autocapture: false`, `capture_pageview: false`, `capture_pageleave: false`, `capture_heatmaps: false`,
`capture_dead_clicks: false`, `capture_performance: false`, `rageclick: false`, `capture_exceptions: false`
(o jogo captura os erros, com limite e limpeza), `disable_session_recording: true`, `disable_surveys`,
`disable_web_experiments`, `disable_product_tours`, `disable_conversations`, `advanced_disable_feature_flags`
(+ `_on_first_load`), `feature_flag_request_timeout_ms: 1500`, `person_profiles: "identified_only"`,
`persistence: "localStorage"`, `save_referrer: false`, `save_campaign_params: false`, `mask_all_text`,
`mask_all_element_attributes`, `mask_personal_data_properties`, `disableDeviceModel`, `before_send`.

Atenção (achado nos testes): `init(token, opções, "nome")` **com nome cria outra instância** e a original
fica vazia — os eventos sumiam. O código usa a instância que `init` devolve, sem nome.

O SDK descarta em silêncio eventos de navegadores com cara de robô (`HeadlessChrome`, `navigator.webdriver`).
É bom para os dados, mas os testes automáticos precisam se apresentar como navegador comum (ver testes.md).

## 3. Privacidade e consentimento

- **Regra de coleta indefinida = PostHog desligado.** Não herda a ausência de consentimento do GA4.
- `privacy.ts` decide para todas as ferramentas, num lugar só:
  - Playgama, GamePix, Y8: GA4, Clarity, GameAnalytics e PostHog **desligados**; só a telemetria do SDK da
    própria Playgama, na Playgama (como já era).
  - GA4 e Clarity: mesma regra de antes (testado).
  - PostHog: token válido + plataforma liberada + host publicado (ou build de teste) + chave remota +
    regra de coleta definida + consentimento conforme a regra.
- Consentimento: `setAnalyticsConsent("granted" | "denied")` grava em `localStorage["wq-analytics-consent"]`
  e o PostHog para (opt-out) ou começa na hora. **Não há janela bloqueante.** Falta decidir onde o jogador
  escolhe (sugestão: o aviso de privacidade que já existe, `PrivacyNotice`, e um interruptor no Perfil).
- O que nunca sai do aparelho: senha, token, e-mail, uid original, nome de jogador/sala, texto digitado
  (temas, palavras livres, mensagens), dinheiro/pagamento. Lista permitida de propriedades em `allowlist.ts`;
  textos passam por `scrubText` (tira e-mail, sequências longas tipo token/código, query de URL).
- URLs e propriedades internas do SDK: o `before_send` varre **todas** as propriedades do evento e do
  `$set`/`$set_once` (não uma lista fixa): todo endereço http(s) vira só a origem (`$current_url`,
  `$referrer`, `$initial_*`, `$session_entry_*`…), todo `*pathname*` some e e-mail em qualquer texto vira
  `[email]`. Erros: mensagem, tipo e campos `$exception_*` passam por `scrubText`; arquivos da pilha sem
  query. Testado com o SDK real (`posthog-sdk.test.ts`): URL com sala, token e e-mail, referrer com
  campanha, uid original e erro com e-mail/token não aparecem em nenhum byte enviado.
- Recomendação no painel do projeto: **Discard client IP data** ligado e retenção mínima necessária.

## 4. Identidade

- Visitante: ID anônimo do próprio PostHog no localStorage do jogo (no iframe do portal, o armazenamento
  particionado do portal). Não é gerado a cada renderização (o SDK inicia uma vez).
- **Não usamos o `wq-anon` como ID do PostHog**: ele não muda ao sair da conta, então o próximo visitante do
  aparelho herdaria a pessoa anterior (risco avaliado a pedido do dono). O `wq-anon` também não vai como
  propriedade.
- Conta Google ligada: `identify("p_" + 32 hex do SHA-256("wordquest:" + uid))` — sem e-mail, sem uid original.
  O histórico anônimo do aparelho se une à conta no primeiro login.
- Sair da conta: `reset()` imediato (antes de o jogo recarregar). Trocar de conta: `reset()` e depois
  `identify` da nova — nada da anterior passa para a nova.
- Portais: só anônimo; nenhum vínculo entre portais.

## 5. Erros

- Exceções soltas, promessas rejeitadas, erros de renderização (`ErrorBoundary`), arquivos do próprio jogo que
  não carregaram (script/CSS da mesma origem) e erros pegos pelo jogo (`reportError`).
- Antes do `app_ready` ficam na fila em memória (ver §5.1) e só saem se a coleta for liberada.
- Limite: o mesmo erro (origem + mensagem) uma vez por sessão; no máximo 20 por sessão.
- Mensagem e pilha limpas; arquivos da pilha sem query string.
- Falhas esperadas do jogo (sem moedas, palavra errada, sem rede no duelo, anúncio indisponível) continuam
  como eventos de negócio, não exceções.
- Contexto: `source`, `screen`, `game_mode`, mais as propriedades fixas (plataforma, versões, layout).
- Source maps (para ver a pilha legível): `@posthog/rollup-plugin` no `vite.config.ts`, rodando só no CI com
  `POSTHOG_PERSONAL_API_KEY` (escopo error tracking: escrita) e `POSTHOG_PROJECT_ID` como segredos, com
  `deleteAfterUpload: true` e `failOnError: false`. **Não instalado** (pacote novo; precisa de OK).

### 5.1 Fila antes do SDK e o que nunca é enviado

- Tudo que acontece antes de o SDK chegar (eventos e erros da abertura) fica numa **fila em memória**,
  até 100 itens (os mais antigos saem primeiro), com a hora real de cada um.
- O SDK inicia no `app_ready`; se a abertura travar ou quebrar, inicia aos **15 s** mesmo assim (mesma
  decisão de privacidade), para os erros da abertura não se perderem.
- **Limitação aceita:** a fila não é gravada no aparelho. Uma sessão que termina antes do SDK carregar
  (fechou o app nos primeiros segundos, abertura que quebra e o jogador sai antes de 15 s, sem rede para
  baixar o SDK) **não chega ao PostHog**. Gravar a fila em disco para mandar na próxima abertura seria
  envio atrasado de dados de uma sessão anterior; ficou de fora de propósito. O GA4 e o Crashlytics
  continuam cobrindo essas sessões no Android.
- **Nada retroativo sem regra válida** (testado em `posthog.test.ts`):
  - regra indefinida, plataforma fora da lista, portal fechado ou chave remota desligada → a fila é
    jogada fora e nada mais entra nela;
  - `opt_in` sem aceite → a fila é jogada fora; se o jogador aceitar depois, só o que acontecer **dali em
    diante** é enviado;
  - recusa no meio da sessão (inclusive enquanto o SDK carrega) → para na hora, `opt_out` no SDK, fila
    descartada;
  - `notice` → a fila da abertura é enviada, porque a regra já valia desde o início da sessão.
- Marcos "uma vez por sessão" que aconteceram antes de um aceite tardio não se repetem depois dele (o funil
  desse jogador começa no aceite).
- Na partida de reserva dos 15 s, a chave remota `flags.posthog` pode ainda não ter chegado; nesse caso
  vale o padrão do build.

## 6. Ativação gradual em produção (cada passo com OK do dono)

1. Dono cria a organização/projeto no **PostHog Cloud EU** (plano grátis, sem cartão) e define **billing
   limit** por produto. Liga "Discard client IP data". Passa só o token `phc_...`.
2. Definir a regra de coleta (jurídico/LGPD): `notice` ou `opt_in`, e onde o jogador escolhe.
3. Build de teste interno (APK `.teste` ou site local) com o token e `VITE_POSTHOG_ALLOW_LOCAL=1`; conferir
   no Live events do PostHog.
4. **Android** via atualização ao vivo com `VITE_POSTHOG_PLATFORMS=android`, erros ligados. Acompanhar 3 dias
   (volume, erros, `app_ready` × GA4).
5. **Site** (`android,web`).
6. Portais abertos (CrazyGames, GameDistribution, GameMonetize) só depois de conferir as regras de cada um.
7. Painéis (paineis.md) e coortes; depois, se aprovado: flags, piloto de gravação, pesquisas.

Desligar a qualquer momento: `flags.posthog: false` em `content/flags.json` + publish-content (próxima
abertura), ou um build sem `VITE_POSTHOG_ENABLED`.

## 7. Limitações e riscos

- Regra de coleta e texto da política de privacidade ainda não definidos (bloqueia a ativação).
- `tutorial_clue_viewed` é evento novo também no GA4 (1 por jogador novo).
- Volume depende do tráfego pago; com o dobro de jogadores a estimativa ainda fica abaixo de 40% da cota.
- Robôs da Play (pré-lançamento) aparecem como jogadores no GA4; no PostHog parte é barrada pelo filtro de
  robôs do SDK, parte não (OnePlus8Pro sem cidade etc.) — descontar como no GA4.
- Erros de sessões que nunca liberam a coleta são perdidos (por desenho).
- Sem source maps, a pilha dos erros vem minificada.
- `check:browsers` só confere o site (`dist`). Os portais ganharam `npm run check:browsers:portais`. O
  `playgama-bridge.js` (SDK da Playgama, do pacote `@playgama/bridge`) usa sintaxe ES2022 (campos de
  classe) e **já falhava** no ES2021 antes desta mudança. A checagem nova confere esse arquivo à parte em
  ES2022 e todo o resto em ES2021; um arquivo nosso fora do padrão continua falhando (testado plantando
  um arquivo ES2022 no pacote).
- O SDK busca a configuração do projeto (JSON) em `eu-assets.i.posthog.com` a cada abertura: é uma requisição
  a mais (não é script).
- Replay em WebView do Capacitor não é documentado pelo PostHog; o piloto ficaria só na web.
- A GA4 e o PostHog contam usuários de forma diferente (ver paineis.md); não comparar números absolutos.

## 8. Outros destinos na mesma camada (GameAnalytics)

O GameAnalytics está sendo preparado na branch `claude/gameanalytics-79730a`, que ainda não tem commits.
Para os dois não duplicarem lógica, o combinado é:

- **Um só `track()`** (`telemetry.ts`): o GameAnalytics entra como mais uma linha, como o PostHog
  (`gameAnalyticsCapture(name, eventParams)`), recebendo os números como números.
- **Uma só camada de privacidade** (`analytics/privacy.ts`): `providerAllowed("gameanalytics")` já existe
  (hoje: desligado em Playgama, GamePix e Y8). A regra de coleta e o consentimento (`analyticsConsent`,
  `onConsentChange`) devem valer para ele também; estender ali, não criar outra regra.
- **Mesmo contexto** (`analytics/layout.ts`, `analyticsContext.ts`): `layoutCategory`, `gameModeOf`,
  `worldOf`, `analyticsPlatform()` (as dimensões 01 plataforma e 02 layout do GameAnalytics saem daqui).
- **Mesmos marcos**: `game/funnel.ts` (uma vez por jogador) e `ONCE_PER_SESSION`; nada de guardas novas
  para o mesmo evento.
- **Identidade**: nenhum ID de conta para o GameAnalytics sem necessidade; se precisar, o mesmo pseudônimo
  `pseudonymOf()` (`identity.ts`), nunca o uid.
- **Carga**: SDK por `import()` depois do `app_ready`, e o chunk dinâmico **não importa módulos do jogo**
  (receber o que precisa como parâmetro, como o `posthogHost.ts`), senão o empacotador cria um chunk
  compartilhado e a carga inicial cresce (~11 KB medidos aqui).
- **Versão real nos portais**: já feita aqui (commit "Versão real nos builds…"), item 11 do diagnóstico
  do GameAnalytics.
- Ordem sugerida: o GameAnalytics parte desta branch (ou do `main` depois do merge deste PR).
