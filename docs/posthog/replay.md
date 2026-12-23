# Gravação de sessão (Session Replay): preparada, desligada

Estado: **desligada**. O pacote atual nem inclui o gravador (`module.slim.no-external`), e
`disable_session_recording: true` está nas opções.

Preparado em `src/services/analytics/replay.ts`:

- `shouldRecord()`: decide no início da sessão; nunca quando o Clarity está gravando (Android); amostra
  de 20% das sessões de jogador novo e 10% das sessões em tela deitada compacta (os casos que mais
  interessam); nas demais, 0%. Portais fechados nem carregam o PostHog.
- `REPLAY_BLOCK_SELECTOR`: elementos marcados com `.ph-no-capture`, `data-clarity-mask` ou
  `data-analytics-block` somem da gravação (falta marcar loja, compras e perfil antes do piloto).
- `REPLAY_OPTIONS`: mascarar todos os campos e todo texto, sem canvas, sem cabeçalhos nem corpo de rede.

Para um piloto (precisa de OK, e de baixar o gravador no pacote `posthog-js/dist/extension-bundles`):

1. Só no site próprio (no WebView do Android o PostHog não documenta suporte, e o Clarity já cobre).
2. No painel do PostHog, _Replay → Triggers_: gravar só sessões com `tutorial_skipped`, `match_abandon`
   ou `$exception`, com buffer de ~1 minuto antes do gatilho.
3. Limite de cobrança da gravação em 0 além da cota grátis (5 mil gravações/mês).
4. Duração mínima de 5 s, amostragem pelo `shouldRecord`.
5. Revisar 20 gravações e decidir se fica.
