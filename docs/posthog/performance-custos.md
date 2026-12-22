# Performance e custos

## Tamanho dos pacotes (gzip -9, bytes)

Medido em 22/12/2026 com `vite build` de cada modo. "Inicial" = todos os scripts que o `index.html` carrega
ou pré-carrega; "total" = todos os `.js` do pacote.

| Build            | Inicial antes | Inicial depois (desligado) | Inicial depois (ligado) | Δ inicial | Total JS antes → depois (ligado) | ES2021           |
| ---------------- | ------------- | -------------------------- | ----------------------- | --------- | -------------------------------- | ---------------- |
| web              | 602.975       | 605.506                    | 605.587                 | +2.612    | 1.374.753 → 1.458.826            | ok               |
| capacitor        | 602.975       | 605.525                    | 605.595                 | +2.620    | 1.350.893 → 1.435.022            | ok               |
| crazygames       | 603.078       | 605.627                    | 605.731                 | +2.653    | 1.350.785 → 1.435.026            | ok               |
| gamedistribution | 603.103       | 605.695                    | 605.737                 | +2.634    | 1.350.840 → 1.435.022            | ok               |
| gamemonetize     | 603.310       | 605.931                    | 605.985                 | +2.675    | 1.351.045 → 1.435.275            | ok               |
| playgama         | 399.797       | 402.524                    | 402.575                 | +2.778    | 1.373.263 → 1.376.046            | falha (já antes) |
| gamepix          | 598.922       | 601.696                    | 601.729                 | +2.807    | 1.346.510 → 1.349.303            | ok               |
| y8               | 598.937       | 601.757                    | 601.809                 | +2.872    | 1.346.515 → 1.349.369            | ok               |

"Ligado" = token de teste, coleta `notice`, erros ligados, plataformas android, web e portais abertos. Os portais fechados nunca ligam, mesmo com as variáveis.

Leitura:

- **Carga inicial**: cresce poucos KB (fachada, lista permitida, controle de privacidade e captura de erros
  na web), com o PostHog ligado ou desligado.
- **SDK**: ~82 KB gzip num arquivo à parte (`posthogSdk-*.js`), baixado por `import()` **só depois do
  `app_ready`** e só quando a coleta está liberada. Fica fora do pré-cache do service worker. Com o
  PostHog desligado, nunca é baixado.
- **Portais fechados** (Playgama, GamePix, Y8): sem o arquivo do SDK; o pacote cresce só a fachada inerte.
- ES2021 (Chrome 90 / Safari 14.1): ok em todos os arquivos nossos. Na Playgama, o `playgama-bridge.js`
  (SDK do portal, pacote `@playgama/bridge`) usa campos de classe (ES2022) e já falhava antes desta
  mudança. `npm run check:browsers:portais` confere esse arquivo em ES2022 e o resto em ES2021, sem
  esconder outras falhas.
- Opções que pesariam e estão desligadas: autocapture, pageview, heatmaps, dead clicks, web vitals,
  gravação, pesquisas, toolbar. O SDK não baixa script nenhum (`disable_external_dependency_loading`);
  faz um pedido de configuração (JSON) em `eu-assets.i.posthog.com` e manda os eventos em lote para
  `eu.i.posthog.com/e/`.

## Custo (PostHog Cloud, plano grátis, conferido em 22/12/2026)

| Produto                            | Cota grátis/mês | Uso estimado                                               |
| ---------------------------------- | --------------- | ---------------------------------------------------------- |
| Eventos (product analytics)        | 1.000.000       | ~181 mil (teto ~190 mil) com o tráfego de 24/11–21/12      |
| Eventos identificados (com pessoa) | 1.000.000       | só quem liga o Google (`person_profiles: identified_only`) |
| Exceções (error tracking)          | 100.000         | limite de 20 por sessão e 1 por erro repetido              |
| Gravações (replay)                 | 5.000           | 0 (desligado)                                              |
| Pedidos de flags                   | 1.000.000       | 0 (desligado)                                              |
| Respostas de pesquisa              | 1.500           | 0 (desligado)                                              |

- O plano grátis não pede cartão. Se um cartão for cadastrado, definir **billing limit** por produto
  (pode ser 0 além da cota) para nunca cobrar sem querer.
- Com o dobro de jogadores, o uso fica em ~40% da cota de eventos.
- Detalhe do cálculo em [eventos.md](eventos.md#volume-medido-no-ga4-28-dias-24-11-a-21-12-2026).
