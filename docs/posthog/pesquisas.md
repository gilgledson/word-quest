# Pesquisas (Surveys): preparadas, desligadas

Estado: **desligadas** (`disable_surveys: true`; os eventos de pesquisa são barrados no `before_send`).

O plano é mostrar as perguntas **com a interface do próprio jogo** (sem o widget do PostHog, que
carregaria script e CSS de fora) e mandar só as respostas como eventos `survey shown`/`survey sent`
(API "headless").

Preparado em `src/services/analytics/surveys.ts`:

- `surveyAllowed()`: nunca durante o tutorial nem na primeira partida; só numa pausa natural ou depois de
  uma saída voluntária; no máximo uma a cada 14 dias por jogador; com amostragem.
- `EXIT_SURVEY`: pergunta de saída em pt/es/en ("O que fez você querer sair da partida?", seis opções
  curtas: não entendi, difícil, tabuleiro pequeno, problema técnico, não gostei, outro).
- `surveyEvents()`: monta os eventos no formato que o PostHog espera.

Para ativar (cada passo com OK): criar a pesquisa no PostHog como _API_, ligar
`VITE_POSTHOG_SURVEYS_ENABLED`, construir o cartão no jogo e limitar a 1,5 mil respostas por mês (cota grátis).
