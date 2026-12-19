# Login com Google (Android + web) e progresso na nuvem — plano final (v4)

Auditoria sobre o `main` de 19/12/2026 (a59dce3). Autenticação e progresso não econômico **autorizados** (19/12); carteira **não autorizada** — depende de aprovação específica da seção 14.
Histórico: v1 (diagnóstico) → v2 (8 ajustes de segurança) → **v3 (atomicidade, validação de recompensas, gastos concorrentes, classificação do progresso, limites da v1, critérios de aprovação) → **v4 (migração econômica: abertura, rollback, operações antigas, crescimento do nó, invariantes — seção 14, que substitui o que conflitar nas seções 2, 4, 6 e 11)**.
Prioridade: segurança dos dados e preservação das contas existentes acima da velocidade.

---

## 0. Decisões aprovadas

- Identidade principal = **uid atual do Firebase**; Google ligado com `linkWithCredential` (mesmo uid, sem migração de identificador).
- Google Play Games e contas antigas preservados.
- Progresso na nuvem; carteira (moedas/itens) **depois**, só após modo sombra validado.
- Nenhum login antes da 1ª partida. Web: login Google. Android: vincular em Perfil → Conta.

## 1. Diagnóstico (resumo)

- Firebase Auth anônimo na 1ª vez (`src/services/firebaseUser.ts`); tudo que é online é chaveado por `auth.uid`.
- Play Games entra por `playLink` (código de servidor verificado no Google → `playLinks/{playerId} → uid` → custom token). Conflito hoje: fica a conta de maior progresso.
- **Progresso e moedas são decididos pelo cliente** (Dexie + Jogos salvos do Play Games, junção maior/união em `src/game/cloudSave.ts`). Hoje editar o aparelho já dá moedas; o plano não pode piorar isso e deve fechar a porta na nuvem nova.
- Verificado no servidor hoje: pacotes de moedas (`coinPurchase`), Plus/Sem anúncios (`premiumPurchase`), prêmios de liga e do ranking diário (calculados por Functions).
- Origens de moedas já catalogadas no cliente: `src/services/coinFlow.ts`.

---

## 2. Atomicidade do livro-caixa (ponto 1)

### 2.1 O problema

No Realtime Database uma `transaction()` é atômica **só no caminho em que roda**. Gravar o saldo em `wallet/{uid}` e o registro em `walletOps/{uid}/{opId}` em caminhos separados não é atômico: um timeout entre as duas escritas deixaria saldo sem registro (crédito repetível) ou registro sem saldo. O `update()` multi-caminho é atômico, mas **não é condicional** (não lê saldo antes de escrever), então também não serve para "gastar só se houver saldo".

### 2.2 Solução: um nó por jogador, um único `transaction()`

Tudo que precisa ser consistente fica **dentro do mesmo nó** `wallets/{uid}`, alterado só por `wallets/{uid}.transaction()` nas Functions (Admin SDK):

```
wallets/{uid} = {
  balance: 2500,                     // nunca < 0
  items: { "avatar:pirata": 1, … },  // itens comprados com moedas
  rev: 812,                          // sobe 1 a cada commit
  devices: {                         // idempotência das ops do aparelho
    "{deviceId}": { seq: 57, last: { 55: "ok", 56: "insufficient", 57: "ok" } }
  },
  claims: {                          // idempotência das ops do servidor e resgates únicos
    "iap:GPA.3312-…": 1,
    "ach:primeira_vitoria": 1,
    "daily:2026-12-19": 1,
    "league:2026-W51": 1,
  },
  counters: {                        // tetos por dia do servidor (só o dia atual e o anterior)
    "2026-12-19": { win: 7, video: 3, chest: 1 }
  },
  opening: { at, source, deviceId } | null
}
```

- **Saldo, registro e resultado entram no mesmo commit.** Ou tudo, ou nada.
- **Idempotência das ops do aparelho por número de sequência** (em vez de guardar cada `opId`): cada instalação tem `deviceId` aleatório e numera as ops `1, 2, 3…` sem buracos. O servidor aplica a op `n` só se `n == devices[d].seq + 1`; se `n ≤ seq`, a op já foi processada e devolve o resultado guardado (`last` mantém os últimos 50). O nó não cresce com o número de ops.
- Op **recusada também consome a sequência** (resultado guardado), para a fila nunca travar.
- **Idempotência das ops do servidor** (compra, liga, ranking, presente recebido): chave natural em `claims` (`iap:{orderId}`, `league:{semana}`…). Resgates únicos (conquista, página do Livro) também são `claims`.
- `claims` diários e `counters` antigos são podados dentro da própria transação (só dias passados, que não podem mais ser resgatados porque o servidor só aceita a data de hoje/ontem pelo relógio dele).
- **Timeout do cliente**: o aparelho reenvia o mesmo lote com as mesmas sequências → o servidor reconhece e devolve o resultado, sem aplicar de novo.
- **Falha no meio da Function**: se o commit não aconteceu, nada mudou; se aconteceu, a repetição cai no caso acima.
- **Contenção**: o Admin SDK repete a transação quando outro aparelho escreveu ao mesmo tempo; a função de transação é pura (sem efeitos fora do nó), então repetir é seguro.
- **Auditoria**: depois do commit, a Function grava `walletLog/{uid}/{rev}` (cópia do que foi aplicado). Esse registro é só para auditoria/suporte; se falhar, a consistência não depende dele (o `rev` mostra o buraco e um reprocessamento o preenche a partir de `last`/`claims`).
- **Compras com efeito fora da carteira** (ex.: presente para amigo: débito em um nó, crédito em outro): saga com chave idempotente — 1) débito no remetente com `claims["giftout:{id}"]`; 2) crédito no destinatário com `claims["giftin:{id}"]`; 3) uma Function agendada conclui passos 2 que ficaram pendentes. Nunca crédito sem débito correspondente.
- Tamanho: o nó fica em poucos KB (itens + claims finitos + últimos resultados). Alternativa Firestore (transação multi-documento) descartada: o projeto inteiro está no Realtime Database.

### 2.3 Lado do aparelho

- Fila `outbox` no Dexie gravada **na mesma transação Dexie** que muda o saldo local.
- Envio em ordem de sequência; lote de até 50; repetição com espera crescente.
- Uma op só sai da fila com resultado do servidor (aplicada **ou** recusada).

## 3. Validação de cada recompensa (ponto 2)

Regra geral: **o cliente só diz o que aconteceu (tipo + referência); o valor é sempre decidido pela tabela do servidor** (`functions/economy.js`, espelho exato das regras atuais — sem mudar regra de negócio). O `amount` enviado pelo cliente é ignorado, servindo apenas para medir divergência no modo sombra.

| Recompensa | Prova no backend hoje | Política no servidor | Risco aceito |
|---|---|---|---|
| **Compra Google Play** (pacotes) | **Sim** (API da Play) | Crédito gerado pelo próprio `coinPurchase`, `claims["iap:{orderId}"]`. Cliente não manda op de compra. | — |
| **Plus / Sem anúncios** | **Sim** (API da Play) | Não é moeda; ver seção 8 | — |
| **Liga semanal, ranking diário** | **Sim** (calculados por Functions) | Crédito gerado pela Function que fecha a liga/ranking, `claims["league:{semana}"]` / `["rank:{lang}:{data}"]` | — |
| **Presentes entre amigos** | **Sim** (gravados no banco) | Saga débito/crédito (2.2) | — |
| **Vitória em duelo com pessoa** | **Parcial** (sala no banco) | Function confere a sala (`rooms`/`builderGames`) e o vencedor; `claims["duel:{code}"]` | — |
| **Recompensa diária / sequência** | **Sim, pelo relógio do servidor** | Uma por dia do servidor (`claims["daily:{data}"]`); sequência calculada a partir dos próprios `claims` diários | Pular fuso: no máximo 1 dia a mais |
| **Vitória/conclusão de fase (solo, contra bot)** | **Não** (partida roda só no aparelho) | Valor da tabela; teto diário atual (10 vitórias pagas/dia); fase precisa existir; 1ª vitória por fase com bônus só uma vez (`claims`) | Quem forja vitórias ganha **até o teto diário** — o mesmo que já consegue hoje editando o aparelho |
| **Baús (estrelas, baú da sorte)** | **Não** (estrelas vêm do progresso) | Baú por marco só uma vez (`claims["chest:{marco}"]`); sorteio feito **no servidor**; teto diário | Total finito por marco; forjar estrelas abre marcos antes da hora |
| **Conquistas** | **Não** (condição vem do progresso) | Resgate único por conquista do catálogo (`claims["ach:{id}"]`) | Total finito (soma do catálogo) |
| **Grande Livro** | **Não** (palavras vêm do progresso) | Resgate único por página/marco (`claims["book:{id}"]`); palavras precisam existir no catálogo | Total finito (soma do catálogo) |
| **Vídeo premiado** | **Não** hoje | Valor da tabela + teto diário atual; investigar verificação servidor-a-servidor (AdMob SSV; callback S2S da Appodeal) | Até o teto diário de vídeos, até existir SSV |
| **Convite, atualização (100 moedas)** | Parcial | Uma vez por uid (`claims`); atualização: versão < 7.3 registrada antes | Finito |

**Limites de segurança enquanto não houver prova:** tetos diários atuais aplicados no servidor; resgates únicos por catálogo; alerta (log, sem dado pessoal) quando um uid bate o teto vários dias seguidos ou resgata o catálogo inteiro em pouco tempo.

## 4. Gastos simultâneos (ponto 3)

**Correção da v2:** as operações **não** são comutativas. Créditos sem teto comutam; gastos (e créditos com teto) dependem da ordem, porque uma op pode ser recusada por falta de saldo ou por teto.

Política:
1. **Ordem do servidor manda.** As transações em `wallets/{uid}` são serializadas; cada op vê o saldo deixado pela anterior.
2. **Gasto só com saldo**: aplica se `balance ≥ preço` (preço da tabela do servidor), senão `insufficient`. Saldo **nunca** fica negativo; item só entra em `items` junto com o débito, no mesmo commit.
3. **Dois aparelhos gastando as mesmas moedas**: o primeiro a chegar é aplicado; o segundo é recusado. Resultado determinístico para a ordem de chegada.
4. **No aparelho**, para evitar recusas: *disponível para gastar* = saldo confirmado pelo servidor − gastos ainda na fila. Créditos ainda na fila aparecem como "a confirmar" e **não** podem ser gastos. Assim um aparelho sozinho nunca gasta acima do saldo; só dois aparelhos offline ao mesmo tempo podem gerar recusa.
5. **Gasto recusado**:
   - item permanente (avatar, moldura, tabuleiro): volta para a loja e a moeda volta ao saldo mostrado, com aviso;
   - consumível já usado offline (dica numa partida): não dá para "desusar"; fica registrado como `unpaid` (log), saldo **não** fica negativo. Perda máxima limitada ao saldo do outro aparelho; medida em `wallet_unpaid`.
6. **Créditos com teto em ordens diferentes**: o que passa do teto é recusado, qualquer que seja a ordem; o total aceito no dia **nunca passa** do teto (pode ficar abaixo dele).

**Invariantes testadas** (seção 10): `balance ≥ 0`; `balance = abertura + créditos aplicados − débitos aplicados`; todo item em `items` tem débito aplicado; nenhuma `claim` aplicada duas vezes; para todas as permutações de um conjunto de ops, as invariantes valem.

## 5. Progresso × recompensas (ponto 4)

Escrever em `progress/{uid}` **nunca** concede moeda, item ou benefício: nenhuma Function é disparada por escrita em `progress`, e todo resgate passa pela seção 3 (valor e unicidade decididos no servidor).

Classificação dos campos atuais do save (`CloudSave`):

| Classe | Campos | Política |
|---|---|---|
| **Monotônicos** (só crescem) | `stars` (máx. por fase), `wordsFound` e palavras do `book` (união), `daily` feitos (união), `duels` por fase (melhor resultado), `achievements` **atingidas**, `tipsSeen`, `friendsSeen`, `tutorialDone`/`tourDone`/`jokerTourDone` (OU), `towerBest`, `builderStars`, `cleanWins`, `starterHintsUsed` (máx.: só sobe) | `progress/{uid}`, escrita do cliente, junção máximo/união, transação. Repetir é inofensivo. |
| **Reversíveis ou que expiram** | `name`, `avatar`/`frame`/`board` **em uso**, `streak` (quebra), `offerUntil` (prazo), `rewarded` (contagem do dia), `chestsOpened`/`builderChestsOpened` (contador ligado a baús) | Escolhas do jogador (`name`, itens em uso): **última escrita vence**, com `at` do servidor; item em uso só vale se estiver em `wallets.items`. `streak`: calculada no servidor a partir dos `claims` diários (v2); na v1 segue por aparelho. `offerUntil`, `rewarded`, contadores de baú: **saem do progress** e passam para `counters`/`claims` do servidor (v2); na v1 ficam como hoje, por aparelho. |
| **Econômicos** | `coins`, `avatars`/`frames`/`boards` comprados, `videoHints` (dicas guardadas), `iapOrders`, `starterBought`, resgates de conquista/baú/Livro | **Nunca** em `progress`. Na v1: ficam como hoje (aparelho + Jogos salvos do Play Games entre Androids). Na v2: só em `wallets/{uid}`, escritos por Functions. |

As regras do banco validam o formato de `progress` e **recusam** qualquer campo econômico ali.

## 6. Primeira versão multiplataforma (ponto 5)

**Entra na v1:** login/vínculo Google, Perfil → Conta, conflitos com confirmação e backup, sincronização de `progress` (só campos monotônicos + nome/itens em uso), backups, e o livro-caixa **só em sombra**.

**Regras da v1 para a economia:**
- **Nada de moedas/itens passa entre aparelhos pela nuvem nova.** Entre Androids continua o Jogos salvos do Play Games, como hoje (com o gate do dono, seção 7).
- **A web nunca sobrescreve o Android**: a web não escreve moedas em lugar nenhum além das ops em sombra (marcadas com `deviceId` e plataforma), e as ops em sombra não alteram o saldo de ninguém.
- Carteira **por aparelho e por conta**: ao trocar de conta num aparelho, a carteira da conta que sai vai para o backup daquele aparelho e volta automaticamente se o aparelho voltar para aquela conta (é devolver os próprios dados, não juntar). A conta que entra usa a carteira que aquele aparelho já tem guardada para ela ou, se não houver, o estado inicial de um jogador novo.
- **Texto claro na tela**, em Perfil → Conta e no login da web:
  > "Sua conta guarda fases, Grande Livro, conquistas, liga, amigos e duelos. **Moedas e itens ainda ficam em cada aparelho** — em breve vão junto também."
- **Pendências nunca descartadas**: trocar de conta e sair exigem a fila **vazia** (enviada e confirmada). Sem conexão → a troca/saída não acontece ("Conecte-se para trocar de conta"). Como trocar de conta já exige rede (verificação da conta Google), isso não bloqueia nenhum fluxo legítimo. Backup local + servidor é feito antes, como segunda proteção.
- Ops em sombra da v1 usam o **mesmo formato** da v2: quando a carteira for ativada, nada precisa ser convertido.

**Abertura da carteira:** substituída pela seção 14.1 (a política de "maior saldo entre snapshots" da v3 foi descartada).

## 7. Conflitos Google × Play Games (mantido da v2, com ajustes)

Nunca mescla. Toda troca: (a) prova de posse das contas envolvidas, (b) fila vazia, (c) backup das duas pontas, (d) confirmação explícita.

- Prova: sessão atual do Firebase; token do Google verificado **no servidor** (`conflictPeek`, `google-auth-library`, audiência = client IDs do projeto → `getUserByProviderUid`); Play Games pelo código de servidor do `playLink`.
- **Caso A** — aparelho em A, Google já ligado a B: mostra resumo de A e de B (sem e-mail nem ids); padrão "Continuar em A"; "Usar B neste aparelho" troca **substituindo** o progresso local pelo de B.
- **Caso B** — aparelho em B (com Google), Play Games do celular ligado a A: `playLink` responde `conflict`, **não troca** e os Jogos salvos do Play Games (que são de A) **não** são juntados. Aviso em Perfil → Conta.
- **Caso C** — contas sem Google (todas as de hoje): **como hoje**, só com backup local antes da troca automática e envio da fila antes.
- **Gate do Play Games**: `mergeCloud` com o save do Play Games só roda se `playLink` confirmar que o uid do aparelho é o dono de `playLinks/{playerId}`.

## 8. Plus e compras verificadas (mantido)

- Nenhum direito vem de dado local, de `progress` ou de um save. Android: Play Billing + `premiumPurchase`, como hoje. Web na v1: sem benefícios do Plus (sem anúncios lá já é o normal).
- Futuro: `entitlements` lê `premiumPurchases` do uid e **revalida na API da Play** (reembolso/cancelamento), idealmente com notificações em tempo real da Play.

## 9. Web: popup, redirect e proxy (mantido da v2)

`signInWithPopup`/`linkWithPopup` a partir do clique; popup bloqueado → redirect. Proxy de `/__/auth/*` no Caddy **antes** do `try_files`, `authDomain: jogar.wordquest.com.br` só no build web, `navigateFallbackDenylist: [/^\/__\//]` no service worker, URI `https://jogar.wordquest.com.br/__/auth/handler` no cliente OAuth web, domínio autorizado no Firebase Auth. WebView de apps (Instagram/Facebook) → "Abra no navegador". Matriz: Chrome, Edge, Firefox, Safari (macOS), Chrome Android, Safari iOS, PWA instalado; popup e redirect forçado em cada um.

Flags (mantidas): `googleLink`, `googleSignIn`, `cloudSync.progress`, `cloudSync.wallet` (`off`/`shadow`/`enforce`). Nenhuma flag encerra sessão nem apaga fila/backup.

---

## 10. Testes automatizados

**Livro-caixa (funções puras, vitest; a função de transação é pura e testável sem Firebase)**
- Repetição: mesmo lote 2×, 3×, com e sem resposta perdida → aplicado 1×, mesmo resultado devolvido.
- Sequência: op fora de ordem (`n > seq+1`) → recusada sem consumir; `n ≤ seq` → resultado guardado.
- Concorrência: todas as permutações de ops de 2–3 aparelhos (créditos, créditos com teto, gastos, compras) → invariantes da seção 4.
- Gasto sem saldo → `insufficient`, saldo intacto, sem item.
- Claims: compra/liga/conquista/página repetidas → 1×.
- Poda de `counters`/`claims` diários não reabre resgate.
- Saga de presente: falha entre débito e crédito → conclusão pela Function agendada, nunca crédito sem débito.
- Abertura e migração: ver testes da seção 14.6.

**Functions (emulador)**
- `walletSync` com contenção real (N chamadas paralelas no mesmo uid) → invariantes valem.
- Timeout simulado depois do commit → repetição não duplica.
- Valor do cliente ignorado (op com `amount` inflado → aplica o da tabela, registra divergência).
- `coinPurchase` repetido com o mesmo pedido → um crédito.
- `conflictPeek` com token inválido / de outra audiência / expirado → recusado.

**Regras do banco (emulador, `@firebase/rules-unit-testing`) — escrita fraudulenta**
- Cliente escreve em `wallets`, `walletLog`, `openings` de outro uid, `premiumPurchases` → negado.
- `progress` com campo econômico (`coins`, `avatars`, `iapOrders`…) → negado; de outro uid → negado; grande demais → negado.
- `backups` de outro uid: leitura negada.

**Cliente (vitest + fake-indexeddb)**
- Perda de conexão: ops na fila, envio ao voltar, sem duplicar; *disponível para gastar* exclui créditos pendentes.
- Troca de conta e logout com fila cheia → bloqueados; com fila vazia → backup + troca; voltar à conta restaura a carteira do backup.
- Migração do Dexie (versão nova, tabelas `outbox`/`backups`) sem perder dados.
- Restauração: reinstalação (banco vazio) + Google → recupera `progress`; save local mais antigo não sobrescreve nuvem mais nova.
- **Jogadores com progresso no Play Games**: vincular Google mantém uid, moedas e Jogos salvos; caso B não junta save de outro jogador; reinstalar com Play Games + Google recupera o mesmo perfil; conta Play Games sem Google segue idêntica (caso C).

**E2E (Playwright + emuladores do Auth/Database/Functions)**: visitante → Google, conta já ligada → conflito, cancelar, offline, fechar/abrir, sair/entrar, web não altera carteira do Android.

**Manuais**: os 15 cenários do pedido original no emulador Android e na matriz de navegadores.

## 11. Lançamento

1. **Backend e testes**: regras (`progress`, `wallets` só leitura, `backups`), `economy.js`, `walletSync` (sombra), `conflictPeek`, `playLink` caso B, `coinPurchase`/liga/ranking gerando claims em sombra. Flags desligadas.
2. **Persistência e backups**: Dexie `outbox`/`backups`, envio de `progress`, gate do Play Games. Atualização ao vivo, flags desligadas.
3. **Login Google na web** para contas de teste (lista em `flags.json`): Caddy, service worker, vincular/entrar, Perfil → Conta, conflito.
4. **Login Google nativo no Android**: plugin Credential Manager, AAB novo; botão só nessa versão nativa.
5. **Liberação gradual**: `googleLink` para 10% → 50% → 100%, com os critérios A a cada degrau.
6. **Livro-caixa em sombra** para todos com conta Google, 1–2 semanas.
7. **Ativação da carteira** (`enforce`) só com os critérios B e OK do dono.

### Critérios A — autenticação (para avançar etapas 3 → 5)
- Todos os testes automatizados e os 15 cenários manuais passando.
- `google_link_ok / google_link_start` ≥ 90% (fora cancelamentos).
- **Zero** troca de uid não pedida (`account_switched` só em casos C e trocas confirmadas).
- Nenhuma queda em D1 nem aumento de falhas/travamentos na versão.
- Nenhum relato de perda de progresso; backups gravados em 100% das trocas/saídas.
- Matriz de navegadores ok em popup e redirect.

### Critérios B — sincronização econômica (para a etapa 7)
- Testes do livro-caixa (permutações, repetição, contenção) passando no CI.
- Sombra por ≥ 7 dias com ≥ 95% das carteiras com divergência zero entre servidor e aparelho (a diferença restante explicada: ex. ops fora do teto em quem editou o aparelho).
- `walletLog` sem buraco de `rev` não explicado; nenhuma `claim` aplicada duas vezes.
- Taxa de `insufficient` e `wallet_unpaid` próxima de zero em jogadores normais.
- Custo de leitura/escrita do banco dentro do esperado.
- Ensaio de rollback **seguro** (seção 14.2: pausa com saldo confirmado, nunca volta ao saldo local) feito em conta de teste sem perda.

Rollback: `googleLink` off esconde novas ligações; `cloudSync.*` off pausa envios (fila guardada); depois de `enforce`, **não existe volta ao saldo local** — ver seção 14.2. Contas ligadas mantêm o mesmo uid.

---

## 12. Riscos

### Resolvidos pelo plano
| Risco | Como |
|---|---|
| Saldo e registro fora de sincronia | Um nó por jogador, um `transaction()` (2.2) |
| Crédito duplicado em repetição/timeout | Sequência por aparelho + `claims` com chave natural |
| Gasto sem registro / item sem débito | Débito, item e resultado no mesmo commit |
| Saldo negativo / gasto acima do saldo | Gasto só com saldo; disponível = confirmado − gastos pendentes |
| Cliente inventar valor de recompensa | Valor sempre da tabela do servidor |
| Resgate repetido de conquista/baú/Livro/compra/liga | `claims` únicos |
| Escrita em `progress` gerar moedas/itens | Campos econômicos proibidos nas regras; nenhuma Function disparada por `progress` |
| Web sobrescrever saldo do Android | v1 não sincroniza carteira; ops em sombra não mudam saldo |
| Perder pendências em troca/logout | Troca/saída só com fila vazia + backups |
| Mesclar contas Google e Play Games | Sem mescla; prova de posse + confirmação; gate do save do Play Games |
| Troca de identificador de contas antigas | uid mantido; caso C igual a hoje |
| Plus por dado local | Direitos só pela Play/servidor |
| Redirect quebrado no próprio domínio | Proxy `/__/auth`, denylist do service worker |

### Aceitos temporariamente
| Risco | Limite | Até quando |
|---|---|---|
| Vitórias solo, baús, conquistas e Livro não são prováveis no servidor | Tetos diários atuais e resgates únicos finitos; alerta de abuso | Sem prazo (exigiria rodar a partida no servidor) |
| Vídeo premiado sem verificação | Teto diário atual | Até SSV da mediação (investigar Appodeal/AdMob) |
| Saldo de abertura vem do aparelho (moedas de antes da nuvem não são prováveis) | Uma vez por conta; maior entre aparelhos, nunca soma | Permanente (migração) |
| Dica usada offline em dois aparelhos sem saldo | Registrada como `unpaid`, limitada ao saldo | Medido em `wallet_unpaid` |
| v1: moedas e itens por aparelho na web | Texto claro na tela | Ativação da carteira (etapa 7) |
| Visitante anônimo que troca para outra conta perde o acesso ao seu perfil anônimo | Confirmação explícita + backup no servidor (recuperável só via suporte) | Permanente (conta anônima não tem como provar posse depois) |
| Jogos salvos do Play Games continuam com a junção "maior valor" entre Androids (moeda gasta pode voltar) | Comportamento atual, inalterado | Até a ativação da carteira, quando o save do Play Games deixa de levar moedas |
| Plus sem benefícios na web | — | `entitlements` revalidado (futuro) |

## 13. Pendências do dono
1. Aprovar este plano final.
2. Console: provedor Google no Firebase Auth (`wordquest-online`); SHA-1/SHA-256 das chaves de assinatura e de upload; URI `https://jogar.wordquest.com.br/__/auth/handler` no cliente OAuth web; domínio autorizado; tela de consentimento.
3. Lista de contas de teste para as flags.

---

## 14. Migração econômica — correções v4 (aprovação específica pendente)

Esta seção substitui tudo o que conflitar nas seções 2, 4, 6 e 11. **Nada dela é implementado** até aprovação própria. `cloudSync.wallet` fica em `off` até lá (nem a sombra é ligada sem OK).

### 14.1 Abertura: um livro-caixa só, sem "maior saldo"

**Problema da v3.** "Maior saldo entre snapshots + ops posteriores de cada aparelho" conta duas vezes: um Android que juntou o save do Play Games (moedas = maior valor) já tem dentro do saldo os ganhos de outro aparelho, e esses ganhos também chegam como ops.

**Regra nova: o saldo da conta é sempre `âncora + ops registradas`, e nada de fora entra depois da âncora.**

1. **Âncora (marco de migração)**: no 1º contato em sombra de uma conta, a Function grava, **na mesma transação** de `wallets/{uid}`, `anchor = { epoch: 1, balance, items, deviceId, seqAtAnchor, at, source }` com o estado do aparelho **depois** da junção do Play Games (só uma vez; `anchor` existente nunca é trocado). É o único momento em que um saldo vindo do aparelho é aceito. Fica registrado em `walletLog` (auditável: âncora + ops = saldo).
2. **Ops**: só eventos reais de ganho/gasto (origens do `coinFlow.ts`). **A junção com o save do Play Games (`nuvem`) nunca gera op** — ela só move cópias do mesmo saldo entre aparelhos. Assim cada ganho é contado uma vez, pela op do aparelho onde aconteceu, por mais que o Play Games o copie para outros.
3. **Outros aparelhos da mesma conta** (outro Android, a web): ao entrar em sombra mandam um *snapshot de adesão*. Ele **não** muda o saldo: o servidor guarda `joinDelta = snapshot − saldo do livro-caixa naquele instante` só para medir. Ops com `seq ≤ seqAtJoin` daquele aparelho ficam **fora** do livro-caixa (já estão "dentro" do snapshot, que não foi aplicado); só ops novas entram.
4. **Diferença na ativação**: `joinDelta > 0` = moedas que existiam só naquele aparelho e não passaram pelo Play Games (ex.: ganhas offline antes da sombra). Política: **não somar automaticamente**. Se `joinDelta` de algum aparelho for > 0 e ≤ um limite (ex. 300 moedas), entra **uma vez** como op `reconcile:{deviceId}` (chave única); acima disso, a conta fica em sombra e vai para revisão manual. Nunca há duas reconciliações para o mesmo aparelho.
5. **Web**: visitante web que entra numa conta existente **não** manda adesão com o saldo de visitante (ficou no backup do visitante). A web da conta começa do estado inicial e só manda ops novas. A web **nunca** escreve moedas no save do Play Games (não tem acesso a ele) — logo nunca sobrescreve o Android.
6. **Ativação (`enforce`) por conta**, não global: `wallets/{uid}.mode = "enforce"`, `epoch: 2`, gravados na transação. Requisitos: todos os aparelhos vistos nos últimos 30 dias da conta estão numa versão que entende `enforce` (registrada na adesão) e sem fila pendente; drift da conta = 0 ou explicado. No mesmo commit, o servidor fixa `enforcedAt`.
7. **Depois de `enforce`**: o save do Play Games **para de levar moedas e itens** (o campo continua sendo escrito para versões antigas, mas a versão nova ignora `coins` da nuvem do Play Games numa conta em `enforce`). Ops pendentes da sombra que ainda não chegaram são aplicadas normalmente pela sequência — já estavam previstas no livro-caixa, não há reaplicação.

Resultado: cada efeito entra **uma vez** (pela op), a âncora é única e verificável, Play Games e web não somam nada.

### 14.2 Rollback depois de `enforce`

- **`enforce` é de mão única por conta.** A flag global `cloudSync.wallet` **não** devolve uma conta em `enforce` ao saldo local. Valores:
  - `off` / `shadow`: valem só para contas que **ainda não** foram ativadas;
  - `pause`: para **todas** as contas em `enforce`, o app mostra o último saldo confirmado, guarda as ops na fila, **permite gastar só o disponível** (confirmado − gastos pendentes) e não envia nada; nenhum saldo local "volta a valer".
- Emergência no servidor: `walletSync` em manutenção responde "tente mais tarde"; ops ficam na fila (com sequência, então nada duplica quando voltar).
- Correção de um saldo errado: **op de ajuste** auditada (`adjust:{ticket}`, chave única, feita por Function administrativa), nunca reescrita do nó.
- Atualização ao vivo: depois da 1ª conta em `enforce`, é **proibido** voltar o live para uma versão que não entende `enforce` (o app antigo trataria o saldo local como verdade e não registraria ops). O script de publicação recusa (checagem de versão mínima). Se um aparelho antigo aparecer mesmo assim, o servidor o vê sem ops e a conta continua com o saldo confirmado; o que o app antigo mexeu localmente é descartado na próxima abertura da versão nova **com backup local** antes (recuperável por suporte).

### 14.3 Operações antigas e identificador do aparelho

- **Sequência fora da janela dos últimos 50 resultados**: se `n ≤ devices[d].seq` e não há resultado guardado, a op **já foi processada** (a sequência só avança com commit). O servidor responde `{ status: "processed", result: "unknown" }` com o saldo e os itens confirmados. O aparelho tira a op da fila e **adota o estado confirmado**: se ela foi aplicada, o efeito já está no saldo; se foi recusada, o item não está em `items` e o app desfaz o item local. Não há crédito duplicado (nada é reaplicado) nem débito perdido (o saldo confirmado é a verdade).
- **Histórico completo** opcional em `walletLog/{uid}/{deviceId}/{seq}` (gravado depois do commit), só para suporte; a correção não depende dele.
- **`deviceId` único depois de reinstalar**: gerado com `crypto.randomUUID()` na 1ª abertura (reinstalação = id novo, sequência do 1). Risco real: o `allowBackup="true"` do Android (Backup automático) pode **restaurar** o IndexedDB com o `deviceId` e a sequência antigos num celular novo, enquanto o antigo continua em uso → dois aparelhos com o mesmo id. Defesas:
  1. cada op leva um *hash* do seu conteúdo; o servidor guarda o hash junto dos últimos 50 resultados;
  2. antes de enviar, o aparelho compara: se o servidor já tem `seq` maior que a última confirmada localmente, e os hashes dessas posições não batem com as ops da própria fila, outro aparelho usou o mesmo id → o aparelho **gera um id novo e renumera só as ops pendentes** (as já confirmadas continuam no livro-caixa);
  3. a fila de um aparelho nunca tem mais de 50 ops em trânsito, para essa comparação caber sempre na janela;
  4. excluir o banco do WebView do Backup automático (`dataExtractionRules`) ou guardar o `deviceId` fora dele (SharedPreferences com `noBackupFilesDir`), a decidir na implementação da carteira.

### 14.4 Tamanho do nó transacional

Cada tipo de `claim` precisa ser **finito** ou ter **prazo verificado no servidor** — assim dá para apagar o que venceu sem reabrir o resgate.

| Claim | Classe | Política |
|---|---|---|
| Conquistas, páginas do Livro, marcos de baú, bônus da 1ª vitória por fase | **Finita** (catálogo) | Guardada como *bitset* por catálogo (`ach: "base64…"`, índice estável por id). Centenas de itens = poucas centenas de bytes. |
| Diário, sequência | Prazo (data do servidor) | Só hoje/ontem são aceitos; o que é mais antigo que `dailyFloor` é apagado e recusado. |
| Liga, ranking diário | Prazo | Gerados pela Function no fechamento; aceitos só para a semana/data recém-fechada; mantém 2 semanas / 3 dias. |
| Compras na Play (`iap:`) | Ilimitada → **prazo** | Aceita só compra **não consumida** (a Play recusa a segunda vez depois do consumo) e com `purchaseTime` ≤ 30 dias; claim apagada após 30 dias. A idempotência fora da janela vem do estado de consumo da Play. |
| Presentes | Ilimitada → prazo | Presente vale 30 dias (o servidor recusa mais velho); claim mantida 30 dias. |
| Duelos com pessoas | Ilimitada → prazo | Sala encerrada há ≤ 7 dias; claim mantida 7 dias. |
| `devices` | Cresce por instalação | Aparelho sem op há 180 dias é removido, **só** se a fila dele não puder mais chegar (o app recusa enviar ops com mais de 90 dias e gera id novo). |

- **Monitoramento**: a Function mede o tamanho do nó (JSON) a cada commit; log `wallet_node_bytes` em faixas; alerta acima de 32 KB; acima de 128 KB recusa novas ops daquela conta com erro auditado (as ops ficam na fila, nada se perde) até revisão.
- **Histórico**: `walletLog` (só acrescenta, fora da transação) guarda tudo para auditoria e suporte; a idempotência nunca depende dele.

### 14.5 Invariantes (corrigidas)

1. `balance ≥ 0`.
2. `balance = anchor.balance + Σ créditos aplicados − Σ débitos aplicados` (com reconciliações e ajustes como ops).
3. Todo item em `items` tem um débito aplicado (ou veio da âncora).
4. Nenhuma `claim` e nenhum `(deviceId, seq)` aplicado duas vezes.
5. **Por dia e por tipo com teto: Σ créditos aceitos ≤ teto** (não precisa ser igual: depende de quantas ops existiram e da ordem).
6. Para toda permutação de um conjunto de ops, 1–5 valem; o saldo final pode variar com a ordem apenas pelos gastos/créditos recusados, e cada recusa tem motivo registrado.

### 14.6 Testes adicionais (carteira)

- **Snapshots sobrepostos**: dois Androids com o mesmo save do Play Games (saldo já copiado) + web → âncora única; ganhos copiados pelo Play Games não entram duas vezes; `joinDelta` = 0 quando tudo veio do Play Games; `joinDelta > 0` só com moedas exclusivas de um aparelho; reconciliação aplicada uma vez só, mesmo com a adesão reenviada.
- **Ops antes/depois da adesão**: `seq ≤ seqAtJoin` ignoradas; `seq > seqAtJoin` aplicadas uma vez.
- **Rollback depois de gasto**: conta em `enforce` gasta 300; `pause` → saldo mostrado = confirmado − pendentes, nunca o local antigo; volta de `pause` → fila enviada sem duplicar; versão antiga simulada não altera o saldo confirmado.
- **Ops antigas reenviadas**: op com `seq` fora da janela de 50 → `processed/unknown`, aparelho adota o confirmado; crédito não duplica; débito recusado desfaz o item; débito aplicado permanece.
- **`deviceId` clonado** (Backup automático): dois aparelhos com o mesmo id → o segundo detecta pelo hash, troca de id, renumera pendentes; nenhuma op perdida ou duplicada.
- **Crescimento**: 10 mil compras/presentes simulados ao longo de meses → nó estável por causa da poda com prazo; compra consumida reenviada fora da janela → recusada pela Play.
- **Tetos**: ops de vários aparelhos em ordens diferentes → Σ aceito ≤ teto em todas.

### 14.7 O que fica implementado agora (autorizado em 19/12)

Login Google na web, login/vinculação no Android, preservação do Play Games e do uid, conflitos, backup/recuperação, sincronização dos campos **monotônicos e de escolha** (seção 5) e testes. **Moedas e itens: comportamento atual, sem nenhuma op, sombra ou `wallets`.**

---

## 15. Implementação — autenticação e progresso não econômico (19/12/2026)

Branch `login-google` (a partir do `main` a59dce3), PR #229. **Publicado em 19/12/2026 com OK do dono:** provedor Google ativado (pelo dono), regras do banco (`progress`, `backups`) e Function `playLink`; conferido no ar com visitante descartável (progresso válido aceito, moedas recusadas, leitura/escrita de outro recusada, cópia não sobrescreve nem é lida; dados do teste apagados). **Não publicado:** atualização ao vivo, Caddy, AAB. Todas as flags novas vêm **desligadas**. Web client ID em `googleWebClientId`.

### O que foi feito

| Entrega | Arquivos |
|---|---|
| Progresso não econômico (classificação, junção, formato do banco) | `src/game/progressSync.ts` |
| Login/vinculação Google (web popup → redirect; Android nativo), conflito, entrar/sair | `src/services/googleAccount.ts` (Firebase, carregado sob demanda), `src/services/accountFlow.ts` (regras dos fluxos), `src/services/googleAvailable.ts` |
| Troca de conta sem mesclar (ajustes do aparelho ficam; carteira por aparelho e por conta) | `src/game/accountSwitch.ts` (`playerForAccount`, `DEVICE_KEYS`) |
| Cópias de segurança (aparelho + servidor) | `src/services/backups.ts`, tabela `backups` (Dexie v4) em `src/services/repository.ts` |
| Play Games preservado: conta com Google nunca trocada; Jogos salvos só com o dono | `functions/account.js` (`playLinkAction`), `functions/index.js` (`playLink` → `conflict`), `src/services/firebaseUser.ts`, `src/services/accountLink.ts`, `src/features/PlayGamesCard.tsx` |
| Telas: Perfil → Conta vinculada, conflito, boas-vindas da web | `src/features/AccountCard.tsx`, `src/i18n/account.ts`, `src/app/styles/secondary.css`, `src/features/pages.tsx`, `src/main.tsx` |
| Regras `progress/{uid}` e `backups/{uid}` | `database.rules.json` |
| Flags `googleLink`, `googleSignIn`, `cloudSyncProgress`, `authProxy` | `src/services/featureFlags.ts`, `src/content/validate.ts` |
| Web: proxy `/__/auth`, service worker | `deploy/caddy/jogo.caddy`, `vite.config.ts`, `src/services/firebaseApp.ts` |
| Android: Credential Manager | `android/.../GoogleSignInPlugin.java`, `MainActivity.java`, `android/app/build.gradle` |

### Ajustes em relação às seções anteriores

- **Sem a Function `conflictPeek`**: a posse da conta Google do conflito é provada pelo próprio Firebase Auth, entrando nela num app secundário do Firebase **só em memória** (`peekAccount`), que lê o resumo (perfil público + progresso) e sai. Menos código no servidor, mesma garantia (o token do Google é conferido pelo Firebase).
- **Marcadores de recompensa já resgatada vão no progresso** (conquistas resgatadas, baús abertos, dicas de boas-vindas usadas): só crescem e só **bloqueiam** pagamentos — receber um marcador nunca paga nada e impede o outro aparelho de pagar de novo. Moedas/itens continuam fora (seção 5).
- **Sessão perdida** (dados do navegador apagados): "Entrar de novo com Google" volta para a mesma conta sem trocar o jogador do aparelho.
- **Troca interrompida no meio** (sessão já na conta nova, jogador ainda o antigo): a sincronização para e o Perfil oferece "Concluir troca" (cópia antes).
- **Troca automática do Play Games (caso C)**: agora com cópia local antes; fora isso, idêntica.
- Avatar pago **não** acompanha a conta (seria usar sem ter comprado).

### Testes

- Automatizados novos: `src/tests/conta-google-progresso.test.ts`, `conta-google-fluxo.test.tsx`, `conta-google-play.test.tsx`, `conta-google-copias.test.tsx` — progresso sem campos econômicos (incl. gravado à força no banco), junção idempotente/comutativa, regras ↔ campos, troca sem mesclar, cópias antes de trocar/sair, troca bloqueada sem cópia no servidor ou com progresso pendente, sessão perdida, sessão de outra conta não grava, flag desligada pausa sem apagar, Play Games (servidor antigo mandando token é recusado), Jogos salvos só com o dono, boas-vindas nunca antes da 1ª vitória.
- Suíte inteira, `tsc`, lint, prettier, build web e compilação Java do Android passando.
- Navegador (localhost): cartão aparece com a flag; 1ª abertura continua direto na fase 1; popup bloqueado cai no redirecionamento e volta sem quebrar.

### Ainda não feito / depende do dono

1. Console (provedor Google e Web client ID já feitos): SHA-1/SHA-256 das chaves de assinatura da Play, de upload e de debug no app Android do Firebase; domínio `jogar.wordquest.com.br` autorizado; URI `https://jogar.wordquest.com.br/__/auth/handler` no cliente OAuth web; tela de consentimento.
2. Deploy pendente: Caddy (`caddy validate` no servidor antes de recarregar); só depois ligar `flags.authProxy`. (Regras e `playLink` já publicadas.)
3. Testes que exigem infraestrutura: regras no emulador do Firebase (`@firebase/rules-unit-testing`; o `firebase-tools` não está instalado aqui), E2E com emuladores, login real na matriz de navegadores, login nativo num celular (moto g14) e os 15 cenários manuais.
4. Android chega só numa AAB nova; até lá o botão Google fica escondido no app (o plugin não existe nas versões da loja).
5. Carteira: nada implementado (seção 14 aguarda aprovação).

### Riscos que continuam

- Uma recompensa pode ser paga duas vezes se for resgatada em dois aparelhos **antes** de qualquer um sincronizar (mesmo comportamento de hoje entre Androids pelo Play Games).
- Visitante anônimo que troca para uma conta Google perde o acesso ao perfil anônimo (cópia no servidor, recuperável só pelo suporte).
- `backups/{uid}` não limita a quantidade de cópias por conta (regra do banco não conta filhos); só o próprio dono consegue gravar.
- `getRedirectResult` vazio (ex.: navegador perdeu a volta) aparece como "Login cancelado"; com o proxy (`authProxy`) isso deve sumir.
