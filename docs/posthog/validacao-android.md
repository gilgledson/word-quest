# Validação real no Android — 22/12/2026

APK de teste (`br.com.wordquest.game.teste`, versão 7.18, pacote `builtin`) gerado só na máquina, com o
PostHog ligado por `.env.capacitor.local` (apagado depois). Projeto **EU 413566**. Nada publicado; o app
da loja, o site e os portais seguem sem PostHog. Consultas feitas pelo MCP em modo só leitura.

Aparelhos: **moto g14** (Android 14, celular em pé, pt) e **emulador** (Android, deitado `compact_landscape`,
inglês, sem conta Google: único jeito de ter um jogador sem progresso restaurado, ver "Tutorial").

## 1. O que chegou

5 aparelhos/instalações (`distinct_id` anônimos), 64 eventos, 0 pessoas identificadas.

| Evento                                                                                                                            | Envios | Observação                                         |
| --------------------------------------------------------------------------------------------------------------------------------- | -----: | -------------------------------------------------- |
| `screen_view`                                                                                                                     |      9 | 2 por abertura (partida e home, ver "Duplicações") |
| `app_ready`                                                                                                                       |      6 | 1 por abertura do app                              |
| `level_start`, `duel_start`, `ad_consent_error`                                                                                   | 5 cada | 1 por abertura                                     |
| `first_autostart`, `language_detected`                                                                                            | 4 cada | 1 por instalação                                   |
| `$exception`                                                                                                                      |      4 | erros provocados de propósito (`window_error`)     |
| `app_hidden`                                                                                                                      |      3 |                                                    |
| `tutorial_clue_viewed` → `tutorial_letter` → `tutorial_word_done` → `tutorial_complete`                                           | 1 cada | emulador, ordem certa                              |
| `first_move`, `first_word`, `first_rival_turn`, `first_duel_end`, `duel_end`                                                      | 1 cada | emulador                                           |
| `book_first_discovery`, `book_onboarding_shown`, `league_joined`, `daily_reward_claimed`, `rewarded_offer_shown`, `match_abandon` | 1 cada |                                                    |

Propriedades em todos: `platform=android`, `app_version=7.18`, `build_version=builtin`, `language`,
`layout_category` (`mobile_portrait` no moto g14, `compact_landscape` no emulador), `orientation`,
`viewport_*`, `screen`, `game_mode` (na partida). `level_start` do tutorial: `tutorial=true`,
`level_number=1`.

Privacidade (conferida no corpo enviado e no PostHog): `$current_url` só `https://localhost`; sem
`$referrer`, sem `$ip` guardado, sem `$pageview`/autocapture/`$set`; nenhum e-mail, uid ou caminho de
sala. O PostHog grava país e cidade aproximada pelo IP (GeoIP) — decidir "Discard client IP" antes dos
jogadores reais.

## 2. Defeitos achados e corrigidos

1. **Versão "?" nos eventos do carregamento.** A versão nativa chega pela ponte do Capacitor depois que a
   fila saía. Agora o SDK espera até 1,5 s por ela. Commit 83466ea. Conferido no aparelho: todos com
   `7.18`.
2. **Todo jogador do Android virava "usuário interno/de teste" e perfil de pessoa.** O app roda em
   `https://localhost`; o padrão do posthog-js (`defaults` 2026-01-30+) marca esse host como teste: chama
   `setInternalOrTestUser()`, que cria perfil (`$process_person_profile=true`, `$epp`) e grava
   `$internal_or_test_user=true`. Efeitos: com o filtro "internal and test users" ligado, **todo o Android
   sumiria das análises**; e cada jogador anônimo viraria perfil (eventos com perfil custam mais).
   Correção: `internal_or_test_user_hostname: null`. Teste novo com o SDK real. Conferido no aparelho:
   `$process_person_profile=false` e nenhuma marca de teste.
3. **Painéis** (rodados no projeto real, só leitura):
   - funis do tutorial davam erro ("expected string, received array") no filtro `tutorial=[true]` → `"true"`;
   - funis do tutorial começavam em `app_ready`, mas no primeiro acesso a fase abre sozinha e
     `level_start` sai **antes** de `app_ready` → o funil parava no 2º passo. Agora começa em
     `level_start` (tutorial=true). Resultado real: 4 → 1 → 1 → 1 → 1;
   - D1/D7 dava 100 % para quem entrou hoje (o LEFT JOIN do PostHog devolve UUID zerado, não nulo).
     Reescrito sem JOIN; dias ainda não fechados saem vazios;
   - erros por versão agrupavam por `build_version` (no app sem atualização ao vivo é sempre `builtin`).
     Agora `pacote = app_version · build_version` ("7.18 · builtin").

As 15 consultas rodam sem erro. Com só os dados do teste, "taxa de sessões com erro" sai vazia (exige 20
sessões por pacote) e D1/D7 ainda não tem dia fechado.

## 3. Tutorial (jogador sem progresso)

No moto g14 o progresso sempre volta: o Play Games guarda o save no próprio aparelho e restaura mesmo sem
internet. Desativar o Play Games no celular do dono não foi feito. O tutorial foi jogado no emulador (sem
conta Google), por Playwright ligado ao WebView (CDP): pista → letras guiadas → palavra → dicas →
1º duelo até o fim (passando a vez). Cada marco saiu **uma vez**, em ordem.

Efeito real a considerar nos números: quem reinstala com save no Play Games abre a fase 1 como jogador
novo (`first_autostart`, `level_start` com `tutorial=true`) **antes** de o save voltar. As 3 aberturas do
moto g14 entraram no 1º passo do funil sem nunca ver o tutorial. O GA4 tem o mesmo efeito.

## 4. Consentimento, sem rede e kill switch (moto g14)

| Caso                                                                                                 | Resultado                                                                    |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| App aberto sem internet (wifi e dados desligados)                                                    | envios falham (status 0); o jogo abre normal                                 |
| Rede de volta com o app aberto                                                                       | o SDK reenvia sozinho (`retry_count=2`, 200); os eventos chegaram ao PostHog |
| Kill switch: `flags.posthog=false` no conteúdo (simulado no cache local do aparelho, nada publicado) | na abertura seguinte o SDK nem é baixado; nenhum envio                       |
| Consentimento recusado (`wq-analytics-consent=denied`)                                               | nenhum envio, SDK não carrega                                                |
| Recusa retirada                                                                                      | volta a enviar (SDK, config e eventos 200)                                   |

Não coberto no aparelho (coberto pelos testes unitários): regra `opt_in` (exigiria outro APK),
recusa no meio da sessão (não há tela que mude o consentimento ainda) e o app fechado antes de a rede
voltar (fila em memória: perde o que não saiu — limite documentado no README §5.1).

## 5. Duplicações

- Nenhum `uuid` repetido.
- Marcos do funil: cada um **uma vez** por pessoa. `app_ready` aparece 2× em 2 instalações — são duas
  aberturas do app (fechei pelo botão voltar e recarreguei), não duplicação.
- `screen_view` 2× em menos de 1 s na abertura: `partida_aventura` e `home`, por causa do
  `first_autostart` (a home monta e a fase abre logo). Telas diferentes; não é envio repetido.
- `first_move`/`first_word` saem 20 ms antes de `tutorial_word_done`: mesma jogada, ordem do código.

## 6. Login, logout e troca de conta Google

Pendente: precisa de contas Google **só de teste** e o login é feito pelo dono no aparelho (o assistente
não digita senhas). O que conferir: `$identify` com `p_` + 32 hex, nenhum e-mail/uid; após sair, novo
`distinct_id` anônimo; ao trocar de conta, os eventos da 2ª conta não caem na 1ª.

## 7. CI

- GitHub, commit 83466ea (correção da versão): tudo verde (pacotes, responsividade, testes 1–4, check).
- Local, com as correções do perfil e dos painéis: lint (só 3 avisos antigos), formatação, `tsc`,
  2.781 testes unitários, build, `check:browsers`, e2e 58/58, responsividade 330 (92 visuais pulados),
  e2e do PostHog 17/17 (pacote com as variáveis de teste; depois regerado sem elas).
