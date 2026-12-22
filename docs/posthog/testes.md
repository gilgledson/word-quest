# Testes da integração

## Unitários (vitest, rodam no `npm test`)

| Arquivo                                          | O que cobre                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/tests/posthog.test.ts`                      | configuração (token, chave privada, host), decisão por plataforma/regra/consentimento, portais fechados para todas as ferramentas, fila antes do início, lista permitida, limpeza de dados sensíveis, uma vez por sessão, limite de erros, falha de arquivo do jogo × script de fora, identidade (login, logout, troca), `before_send`, flags tipadas, categorias de layout das 13 resoluções, replay e pesquisas desligados |
| `src/tests/posthog-sdk.test.ts`                  | o **SDK real** (`posthog-js` 1.467.6) com a rede simulada: não cria `<script>`, só fala com hosts da EU, não pede `/flags`, nem `.js`; os eventos do jogo e o `$exception` chegam no lote, sem `$pageview`/`$autocapture`                                                                                                                                                                                                    |
| `src/tests/telemetry.test.ts`, `clarity.test.ts` | o comportamento antigo do GA4 e do Clarity continua igual                                                                                                                                                                                                                                                                                                                                                                    |

Também:

- `posthog-sdk.test.ts`, 2º caso: com o SDK real, URL com sala/token/e-mail, referrer com campanha, conta com
  uid original e erro com e-mail/token: nada disso aparece em nenhum byte enviado (só origem e pseudônimo).
- `posthog.test.ts`: nada retroativo (regra indefinida, `opt_in` com aceite tardio, recusa durante o
  carregamento).
- `playgama-eventos.test.ts`: com as variáveis do PostHog no build, a Playgama manda o mesmo funil ao Bridge,
  o PostHog fica `sealed_portal` sem fila e os ouvintes de erro da web nem são instalados.
- `posthog-paineis.test.ts`: os painéis só usam eventos e propriedades enviados.

## Ponta a ponta (Playwright, com a rede simulada)

`e2e-responsivo/posthog.spec.ts` (17 casos) só roda com `POSTHOG_E2E=1` e com os pacotes gerados com um
token de teste. Nenhum pedido sai para o PostHog de verdade: as rotas `*.posthog.com` são respondidas
pelo próprio teste, que guarda e decodifica os lotes (JSON, gzip ou base64).

```bash
VITE_POSTHOG_ENABLED=1 VITE_POSTHOG_PROJECT_TOKEN=phc_testeE2Esemvalor000000000000000000000 VITE_POSTHOG_COLLECTION_RULE=notice VITE_POSTHOG_ALLOW_LOCAL=1 VITE_POSTHOG_ERROR_TRACKING_ENABLED=1 VITE_POSTHOG_PLATFORMS=android,web,crazygames,playgama,gamepix npm run build:responsivo
```

```bash
POSTHOG_E2E=1 npx playwright test -c playwright.responsivo.config.ts e2e-responsivo/posthog.spec.ts --project=layout
```

Depois, **gere os pacotes de novo sem as variáveis** (`npm run build:responsivo`) antes de rodar a suíte
visual ou de usar o `dist` para qualquer outra coisa.

Casos:

- site 360×800 e CrazyGames 800×450: tutorial completo e primeira partida; funil na ordem, marcos uma vez
  só, nenhum evento automático, nenhum erro técnico, propriedades de `level_start`, só hosts da EU, URL só
  com a origem;
- Playgama 585×344 e GamePix 360×800: **zero** pedidos ao PostHog;
- CrazyGames nas 13 resoluções da especificação: `app_ready` com a `layout_category` e o viewport certos
  (medidos dentro do iframe do jogo).

Achados que os testes pegaram (já corrigidos):

1. `init(token, opções, "nome")` cria outra instância: nenhum evento saía.
2. O SDK descarta navegador automatizado (`HeadlessChrome`, `navigator.webdriver`): com `POSTHOG_E2E=1` o
   Playwright se apresenta como Chrome comum (só neste teste).
3. O SDK manda um `$set` automático a cada abertura: barrado no `before_send` (custaria um evento por sessão).
4. Script de terceiro bloqueado (Google) virava erro do jogo: agora só arquivos da mesma origem contam.
