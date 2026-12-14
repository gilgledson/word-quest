# Grande Livro das Palavras

Coleção permanente das palavras únicas que o jogador fecha na **Aventura**, no **Diário** e na **Torre**, por idioma. Plano aprovado pelo dono em 13/12/2026 (v2.1).

- Código: `src/game/book.ts` (regras puras), `src/game/bookCatalog.ts` (catálogos sob demanda), `src/services/bookSync.ts` (migração e marcos ao abrir), gancho em `src/features/puzzle/settleSession.ts`, nuvem em `src/game/cloudSave.ts`.
- Catálogo: `node scripts/livro-palavras.mjs --lang pt|es|en` gera `src/data/livro/<idioma>.json` e os relatórios `scripts/data[/<idioma>]/livro-relatorio.md` e `livro-raras.md`. Coleção e raridade ficam **travadas** em `scripts/data[/<idioma>]/livro.json`: gerar de novo só acrescenta palavras novas (`--importar <pasta>` com a classificação delas). Mudança em palavra existente é correção à mão, registrada no relatório.
- Raridade é **estimativa editorial** (frequência estimada 40%, dificuldade no catálogo 30%, complexidade 20%, comprimento 10%), não medição de frequência.
- Flag `book` (`content/flags.json`, padrão desligado em `services/featureFlags.ts`). Desligado: registra em silêncio, não mostra nada e não paga; religar mostra tudo, com o alcançado no período "a resgatar".

## Recompensas

| Marco (por idioma) | Moedas |
|---|---:|
| 5 / 10 / 25 / 50 / 75 / 100 palavras | 10 / 20 / 20 / 20 / 20 / 50 |
| A cada 25 depois de 100 | 20 |
| Primeira Épica / primeira Lendária | 30 / 60 |
| Coleção completa | 100 |
| Presente de boas-vindas (jogadores antigos, uma vez) | 10 a cada 25 palavras migradas, até 200 |

Ids estáveis: `pt:m:25`, `pt:c:animals`, `pt:first:epic`, `pt:first:legendary`, `welcome`. `earned` (alcançado) e `claimed` (resgatado) só crescem.

## Garantias e limitações conhecidas

**Dentro de um aparelho** o resgate é atômico: conferir e pagar acontecem no mesmo `update()` do jogador, que grava o Player inteiro. Clique duplo, render duplo ou app fechado no meio pagam no máximo uma vez.

**Entre abas da versão web** (jogar.wordquest.com.br) não há atomicidade: cada aba tem o seu jogador em memória e a última a salvar vence. O efeito é **perda** do que a outra aba fez (um resgate pode sumir e voltar a ficar disponível), não duplicação. No app Android há um único WebView.

**Entre aparelhos** o merge da nuvem (já existente) faz `coins = max(local, nuvem)`, `claimed`/`earned` = união:

| Cenário | Resultado |
|---|---|
| A e B resgatam o mesmo marco offline | sem duplicação (max) |
| A resgata +20; B ganha +30 numa vitória | fica 130: o +20 de A se perde |
| A resgata +20; B gasta 50 | fica 120: o gasto de B é desfeito (herdado) |
| A e B resgatam marcos diferentes | fica o maior saldo: um dos ganhos se perde |

O livro não cria duplicação nova; herda as perdas/ganhos indevidos do `max`, que valem para todas as moedas do jogo. Corrigir isso exige um livro-caixa de moedas por aparelho (fora deste escopo). O livro **não paga sozinho no merge**: o que a soma dos aparelhos alcança vira "a resgatar".

**Versões antigas do app sobrescrevendo a nuvem.** O save da Play Games tem um nome fixo no código nativo (`SAVE_NAME = "progresso"`, `PlayGamesPlugin.java`). Um app sem o livro (nativas fora da lista `--native` da atualização ao vivo, ou sem rede) grava o save sem `book`. O aparelho novo não perde nada (o merge mantém o local); só perde quem restaura nesse save depois de reinstalar ou trocar de aparelho. Nesse caso a migração reconstrói o que der a partir de `wordsFound` (datas e origens viram "antes desta atualização") e os marcos cobertos pelo presente voltam como resgatados; marcos naturais resgatados podem voltar a ficar disponíveis (≤ ~400 moedas no pior caso). Mitigação definitiva: um snapshot separado para o livro, que exige versão nativa nova.

**Eventos de primeira vez** (`book.seen`) sincronizam pela nuvem, mas podem disparar duas vezes se dois aparelhos ficarem offline antes de sincronizar.

## Migração dos jogadores antigos

- Aventura (e Diário): idioma pelo prefixo do id da fase; só palavras do catálogo daquele idioma; data desconhecida.
- Torre: os ids são iguais nos três idiomas; a grade jogada é reconstruída pela semente (`tower.seed`) em cada idioma e o registro entra só no idioma cuja grade contém todas as palavras. Ambíguo ou sem semente: fica de fora.
- Marcadores separados (`migrated.adv`, `migrated.tower`): falha ao carregar estoques da Torre repete na próxima abertura. O presente só é calculado com as duas partes prontas, pelas palavras migradas; os marcos de contagem até esse número ficam como pagos, e os acima (descobertas naturais) pagam normalmente.

## Dados do espanhol

DANAR e LENA aparecem sem Ñ em duas variantes; corrigir o conteúdo dá conflito de letras nos cruzamentos (precisa refazer as variantes). O livro conta as duas como DAÑAR e LEÑA (`BOOK_ALIASES`, só no espanhol).

## Conteúdo remoto

O catálogo de cada idioma vai como parte `book` das partes do Hosting (`publish-content`, ~35 KB por idioma), junto com as fases: palavra nova e fase nova chegam juntas. Não vai para o banco (RTDB) dos apps antigos. Apps já instalados ignoram a parte (teste `src/tests/livro-conteudo.test.ts` com a cópia congelada de `joinContent`/`validateContent` em `src/tests/fixtures/content-v1`). Um catálogo inválido reprova a publicação (`bookCatalogErrors`, `src/content/bookCheck.ts`). Sem conteúdo publicado, vale o catálogo embutido no app.

## Economia (catálogos atuais)

| Idioma | Palavras | Marcos de contagem | Coleções (14 × 100) | 1ª Épica + Lendária | Máximo |
|---|---:|---:|---:|---:|---:|
| pt | 1.294 | 1.080 | 1.400 | 90 | 2.570 |
| es | 1.092 | 920 | 1.400 | 90 | 2.410 |
| en | 1.278 | 1.080 | 1.400 | 90 | 2.570 |

Acompanhar `coins_flow` com `source=livro` e a faixa do saldo (`coins_bucket`).

## Medição

| Evento | Parâmetros | Quando |
|---|---|---|
| `book_exposure` | flag, variant=v1, place | 1ª vez que o livro aparece na abertura (home, resultado, livro) |
| `book_first_discovery` (também no Clarity) | mode, count | 1ª palavra do jogador (`seen`) |
| `book_onboarding_shown` (também no Clarity) | mode, count | apresentação no resultado (uma vez) |
| `book_session_summary` | mode, new, epic, legendary, total, level | resultado com palavras novas |
| `book_next_goal_shown` | kind, remaining | resultado com palavras novas |
| `book_milestone_reached` | kind (m/c/first), value, total | marco alcançado numa jogada |
| `book_collection_complete` | collection | coleção completa numa jogada |
| `book_reward_claimed` | kind, coins, total | resgate pago |
| `book_first_open` / `book_open` | from (home/perfil/resultado/onboarding/direto), total, level, pending | abrir `/livro` |
| `book_word_detail_open` | rarity, collection, migrated | abrir uma palavra |
| `book_migrated` | words, coins | presente calculado (diagnóstico) |
| `book_unclassified` | count, mode | palavra sem catálogo (diagnóstico, mesmo com a flag desligada) |

Propriedades do usuário: `book_enabled` (on/off) e `book_words_bucket` (0, 1-24, 25-99, 100+). Telas: `livro`, `livro_colecao`. Nenhum evento leva o texto da palavra.

Funil: `first_duel_end` → `book_onboarding_shown` → 2ª partida → `book_milestone_reached` (m:5) → 1º `book_reward_claimed` → D1/D7. Comparação antes/depois por coorte de instalação (país, idioma, campanha, versão), 2 semanas de cada lado; indicativo, não prova.
