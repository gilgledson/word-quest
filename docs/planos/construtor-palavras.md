# Construtor de Palavras: plano de implementação

## Contexto
O WordQuest hoje só tem palavras cruzadas com respostas fixas. Os pontos são contados comparando com a grade de solução, o saco (`Session.supply`) é montado a partir das letras da resposta, e os bots "chutam" usando a solução escondida. O novo modo funciona como um Scrabble: o tabuleiro começa com uma vogal no centro, os dois jogadores compartilham um saco finito, cada um tem 7 peças na mão, as palavras são validadas por dicionário, há casas 2L/3L/2P/3P e os bots geram jogadas reais. Ele entra na aventura (trilha própria), no Casual e no Duelo online, sem mexer no modo clássico nem no progresso salvo.

**Decisões suas:** tudo num PR só; dicionário baixado por idioma (Hosting → IndexedDB) e não embutido no app; pt, es e en juntos.

**Base de código:** o checkout atual (`mensagens-partida`, PR #16, com alterações locais) está 130 commits atrás do `origin/main` (PR #72). O trabalho será feito num worktree novo, no branch `construtor-palavras` criado a partir de `origin/main`. Nada é mexido em `mensagens-partida` nem em `word-quest-montador`.

## Ajustes aprovados pelo dono (1/12/2026), que prevalecem sobre o texto abaixo
1. **Saco:** o total de peças (centro + mãos + saco) e o tamanho da mão (padrão 7) são configuráveis por fase, modalidade e dificuldade. Quando o saco esvazia, a partida entra na **fase final**: cada um joga com o que tem na mão, sem reposição.
   - **Fim padrão:** saco vazio e algum jogador sem peças; 4 turnos seguidos sem pontuar (passar e trocar contam); tabuleiro cheio; impossibilidade de continuar comprovada; desistência ou abandono, que dão a vitória ao adversário.
   - Sem desconto pelas letras que sobram na mão. As outras regras de fim continuam no config.
2. **Medidor:** saco + barra de progresso, com os textos "Restam 25 letras no saco", "Últimas 10 letras!", "Saco vazio" e "Fase final — use suas últimas letras". Nunca mostra "acabou" enquanto houver jogada.
3. **Presets:** tutorial 7×7/24, rápida 7×7/30, fácil 9×9/40, normal 11×11/70 e avançada 13×13/100, todos só no config.
4. **Atomicidade online:** um nó autoritativo único por partida, `builderGames/{code}` = `{public, players/{uid}, secret{bag, seed, appliedMoves}, result, rewards/{uid}}`. A Function (Admin SDK) aplica cada ação com **uma transação sobre `builderGames/{code}` inteiro**, então tabuleiro, placar, mãos, saco, rev, turno, resultado e moveId mudam juntos ou nada muda.
   - **Idempotência:** `moveId` fica em `secret.appliedMoves` (os últimos 20 com a resposta); um reenvio devolve a mesma resposta sem aplicar de novo.
   - `rooms/{code}` (lobby, desafio, push, lista de partidas) vira só um resumo derivado, escrito por um gatilho `onValueWritten(builderGames/{code}/public)`. Esse gatilho é idempotente (só escreve se `rev` for maior) e se corrige a cada escrita, então nunca é a fonte da verdade.
5. **Segurança:**
   - Conferir que a raiz e `builderGames` não concedem `.read`/`.write` em cascata.
   - `public` pode ser lido só pelos 2 uids da partida; `players/{uid}` só pelo próprio uid; `secret` e `result` não têm regra de leitura nem de escrita para clientes.
   - Para salas builder, as regras bloqueiam a criação de `rooms` pelo cliente, a troca de `mode` e a escrita de `state/status/rev/result`; tudo passa pelas Functions.
   - **Recompensas:** ficam em `builderGames/{code}/rewards/{uid}`, gravadas na mesma transação do resultado e resgatadas pelo `builderClaim` idempotente (ver etapa 7).
   - Testes no emulador contra manipulação direta do RTDB e chamadas diretas às Functions com dados forjados.
6. **IA:** nenhuma dificuldade recebe a mão adversária. O especialista estima a resposta do rival a partir das peças ainda não vistas (saco + mão do rival, que ele só conhece como contagem e frequência), por amostragem probabilística. Toda jogada do bot passa pelo mesmo `game.play` do humano. Há benchmarks de desempenho (carregar dicionário e gerar jogada) com orçamento para aparelho fraco, rodando no Vitest e medidos no moto g14 via `adb`.
7. **Dicionários:**
   - `manifest.json` por idioma com `{version, sha256, bytes, url}`;
   - download com barra de progresso, erro e botão "Tentar novamente";
   - sha256 conferido antes de gravar;
   - cache no IndexedDB por `{lang, version}`;
   - uma versão nova só entra para partidas novas, e cada partida guarda a `dictVersion` que usa (online, no `public`);
   - versões antigas ficam guardadas enquanto houver partida que as usa, e a Function tem todas as versões em uso;
   - a validação usa o dicionário completo, nunca as listas do modo clássico;
   - `docs/LICENSES-dicionarios.md` documenta cada fonte (VERO, RLA-ES, enable1) e o que cada licença exige.
8. **Aventura:** uma estrutura com duas trilhas, cada uma com seus mundos, fases, estrelas, baús, progresso e recompensas. Os cenários são compartilhados. O seletor fica dentro do `WorldCard` e cada trilha continua de onde parou.
9. **Visual:** nativo do WordQuest, com fundo do mundo, cards creme e dourados, botões azul/verde/amarelo, avatares com expressões, molduras, peças bege, sons e telas de resultado atuais. Tabuleiro legível em 360×740.
10. **Economia:**
    - o XP da liga é separado dos pontos da partida e calibrado pela duração média (XP por minuto ≈ o do clássico);
    - partidas solo e contra bot local **não** dão XP de liga nem prêmio competitivo, só a recompensa da aventura/casual, igual à do clássico offline;
    - a busca online do Construtor que cair para bot recebe a tabela casual;
    - consumíveis desligados no competitivo.
11. **Estatísticas:** `Player.builderStats` = `{played, wins, losses, draws, words, longestWord, bestMove, bestScore}`, com o percentual de vitórias calculado na hora. Entram também no save na nuvem.
12. **Testes extras:**
    - saco vazio com peças nas duas mãos;
    - saco vazio com um jogador sem peças;
    - última reposição parcial;
    - fim por 4 turnos sem pontuar;
    - empate;
    - queda de rede no confirmar;
    - falha no meio da transação (o emulador força um abort);
    - reenvio após reconexão;
    - chamadas ao mesmo tempo;
    - manipulação de pontos e recompensas;
    - troca de versão do dicionário com partida em andamento;
    - compatibilidade de saves e salas antigas;
    - partidas completas bot × bot nos 3 idiomas;
    - as duas trilhas preservadas.
13. **Execução:**
    - worktree e branch `construtor-palavras` a partir de `origin/main`, um PR, commits por etapa;
    - testes, lint e build ao fim de cada etapa;
    - nada de deploy, publicação de dicionário, regra em produção ou live update sem autorização;
    - flag desligada.

14. **Validação bidirecional obrigatória** (`src/game/builder/words.ts`), a mesma no humano, no bot e na Function, em todas as modalidades:
    - **Extração:** `extractAffectedWords(board, placed)` monta um tabuleiro temporário (sem tocar no oficial). Para cada peça nova, percorre a linha e a coluna inteiras até encontrar uma casa vazia ou a borda. Cada sequência de 2 ou mais letras vira `{start, end, dir, letters, cells, valid, score}`.
    - **Duplicatas:** são removidas pela chave `dir:start:end`, nunca pelo texto da palavra.
    - **Peça isolada:** uma letra sozinha não conta como palavra. A diagonal não forma palavra nem conecta.
    - **Rejeição:** a jogada só vale se todas as sequências forem válidas, além de estar alinhada, sem buracos e conectada (por ortogonalidade) às peças já existentes. Ampliar uma palavra vale se a palavra inteira resultante for válida. Se algo for inválido, nada muda: as peças, os pontos, os multiplicadores e o turno ficam intactos.
    - **Interface:**
      - peças em construção em bege ou azul;
      - sequências válidas em verde, inválidas em vermelho;
      - lista das palavras formadas e das inválidas, com o total só quando tudo for válido;
      - Confirmar desabilitado enquanto houver qualquer sequência inválida;
      - posicionar em lugar provisório é sempre permitido (sem bloquear antes da hora), e mover ou tirar peças é livre.
    - **Bot:** cross-checks por casa (o conjunto de letras que formam uma perpendicular válida) cortam as jogadas impossíveis antes de gerá-las. O resultado ainda passa pelo `game.play`.
    - **Online:** a validação definitiva é feita na Function. A do cliente só serve para o visual.
    - **Testes:**
      - horizontal válida com vertical inválida, e o caso inverso;
      - principal inválida com cruzamentos válidos;
      - paralelas válidas e paralelas inválidas (o caso CASA/SOL do pedido);
      - 3 ou mais palavras numa jogada;
      - palavras iguais em coordenadas diferentes, pontuadas separadamente;
      - ampliação;
      - peças desconectadas, ligação só pela diagonal, letra isolada;
      - bordas do tabuleiro;
      - rejeição inteira de uma jogada parcialmente válida, com o estado original preservado;
      - pontuação de várias palavras sem contar duas vezes.

15. **Assistência de conexão:** `config.assist.connectHints`, ligado em tutorial/iniciante/fácil e desligado em avançada e competitiva. Ele marca de leve as casas vazias ortogonalmente vizinhas de letras já no tabuleiro. Não garante palavra e nunca mostra palavras possíveis.
16. **Confirmar só quando:**
    - as peças estão alinhadas e sem buracos;
    - a jogada está conectada;
    - existe ≥ 1 palavra de 2 ou mais letras;
    - todas as sequências afetadas são válidas.
    Posicionar provisoriamente continua sempre livre.
17. **Transição "FASE FINAL!":** "O saco de letras está vazio. Use suas últimas peças!", um aviso leve de ~1,5 s, sem bloquear. Aparece uma vez por partida (`public.finalPhaseAnnounced`; no offline, na sessão).
18. **Validação do config:** `validateConfig()` roda antes de toda partida e recusa:
    - `totalTiles` < 1 + jogadores × mão;
    - peças demais para o tabuleiro (`totalTiles` > casas × fator);
    - distribuição de letras que não soma o total;
    - vogais insuficientes para as mãos iniciais.
    Uma mão ruim nunca gera peça nova: só é redistribuída devolvendo ao saco e sorteando de novo, mantendo o total. No modo solo é 1 participante: as fórmulas, o fim (saco vazio + mão vazia, ou 4 turnos sem pontuar) e a contagem de peças levam isso em conta.
19. **Mobile:** peças com ≥ 44 px de área de toque, arrastar e também tocar na peça e depois na casa, placar e saco fixos (sticky), Confirmar em destaque verde e animações curtas. Testes em 360×740 e no moto g14 (desempenho, `adb logcat`).

20. **Casas maiores (1/12/2026, pedido do dono):** o Construtor oferece só tabuleiros 7×7 e 9×9, mesmo que isso diminua o número de casas. Presets: tutorial 7×7/24, rápida 7×7/30, fácil 9×9/40, normal 9×9/50, avançada 9×9/64. A trilha da Aventura vai de 7×7/24 a 9×9/68. O motor continua aceitando 11×11 e 13×13 (partidas antigas). O visual do tabuleiro segue `docs/referencias/construtor-tabuleiro-chatgpt.png`: moldura de madeira com aro dourado e medalhão, casas creme com relevo e casas especiais em pastilhas de cor cheia.

21. **Tabuleiro bloqueado e fim antecipado (`src/game/builder/endgame.ts`, aplicado em todas as modalidades):**
    - **Nível 1 (capacidade):** casas totais, ocupadas, vazias e % de ocupação. Tabuleiro cheio encerra na hora (`board_full`). Casas vazias sozinhas nunca encerram, porque uma casa pode virar CASA → CASAS.
    - **Nível 2 (estrutura):** para cada casa de conexão (vazia e vizinha ortogonal de uma letra) e cada direção, confere se ALGUMA letra do alfabeto forma uma perpendicular válida. Qualquer jogada precisa pôr uma peça numa casa de conexão, então se nenhuma casa serve em nenhuma direção, está provado que não há jogada, mesmo com letras no saco (`board_blocked`).
    - **Nível 3 (jogadas):** `moveAvailability(board, rack, dict)` devolve `available | impossible | unknown`, usando o gerador do bot com âncoras, cross-checks e DAWG. Para na 1ª jogada válida; se esgotar o tempo, devolve `unknown` e nunca encerra com busca incompleta.
    - **Regras:**
      - só o jogador da vez sem jogada: ele troca ou passa, e a partida segue;
      - ninguém com jogada, mas o saco ainda permite troca: a partida segue (a regra dos 4 turnos sem pontuar encerra);
      - saco vazio e todos comprovadamente sem jogada: encerra (`no_moves`);
      - **letras que sobram (2/12/2026):** mesmo com letras no saco, se nem juntando todas as que sobram (mãos + saco), com no máximo uma mão de peças, dá para formar palavra, encerra (`no_moves`, "Não há mais palavras possíveis com as letras que sobraram!"). Qualquer mão futura sai desse conjunto, então é prova; busca incompleta não encerra.
    - **Quando roda:** depois de cada ação (jogada, reposição, troca, passar, saco esvaziando) e ao reabrir uma partida. Níveis 1 e 2 no motor, a cada ação. O nível 3 só com o saco vazio: no Web Worker nas partidas locais e na Function no online, onde a decisão é sempre do servidor. O cliente nunca declara o fim.
    - **Fim:** sem desconto das letras na mão; vence quem tem mais pontos, e pontos iguais dão empate. Mensagens por motivo:
      - "Tabuleiro completo!"
      - "Não há mais espaço para novas palavras!"
      - "Não há mais palavras possíveis!"
      - "As letras acabaram!"
      - "Não houve novas jogadas."
    - **Resumo do fim** (`summary`, guardado na partida e mandado à medição): motivo, peças usadas, peças no saco, casas vazias, % de ocupação, turnos e turnos sem pontuar.

22. **Bônus de combinação (2/12/2026):** a jogada que forma mais de uma palavra ao mesmo tempo (a principal e as cruzadas) ganha `multiWordBonus` (padrão 5) por palavra a mais: 2 palavras +5, 3 palavras +10. Vale no motor (humano, bot e servidor), aparece na prévia ("Combo de 2 palavras! +5") e na última jogada do rival. Partidas antigas sem o campo seguem sem o bônus.

23. **Tutorial na primeira vez (8/12/2026):** quem ainda não fez o tutorial (`builderTutorialDone`) é levado a ele antes da primeira partida do Construtor: Aventura, Casual, solo, busca online e desafio a um amigo. Abrir um duelo online já criado não desvia (o amigo pode estar esperando). O destino fica em `?depois=` (só caminhos do app). "Pular tutorial" marca como feito e segue; ao terminar, "Continuar" leva ao destino. "Rever o tutorial" continua no Casual.

## Fatos do código que guiam o desenho (origin/main)
- Rotas em `src/main.tsx`: `play/:id` leva ao `PuzzlePage` (~1540 linhas), e `online/*` leva ao `OnlinePage`. O estado fica na zustand `usePlayer` (`src/stores/player.ts`) e é salvo no Dexie (`src/services/repository.ts`, com o `Player` e o `initialPlayer`). O save na nuvem passa por `src/game/cloudSave.ts`.
- O motor do modo clássico está em `src/game/engine/*`: `RackManager` em `rack.ts`, `normalize`/`key`/`multipliers` em `grid.ts` e `economy` em `types.ts`. Peças da interface que dá para reaproveitar: `hooks/useLetterDrag.ts`, `useTileFlights.tsx`, `useRackSlots.ts`, o visual de `features/puzzle/Board.tsx`, o banco em `TurnControls.tsx` e o `SwapDialog.tsx`.
- Aventura: `src/data/{,en/,es/}worlds.json` + `levels.json`, carregados por `src/data/catalog.ts`. A regra de desbloqueio fica em `pages.tsx` `Campaign` (~152), o card da home em `features/WorldCard.tsx` e os baús em `game/chest.ts` / `HomeChest.tsx`. Os ids do pt são vila…estrelas; en e es têm ids próprios.
- Bots: o elenco está em `src/data/opponents.json` (11 personagens, com nível facil/medio/dificil) e o helper em `game/opponents.ts`. O comportamento está em `game/opponent.ts`, que não serve para este modo.
- Online: tudo é RTDB. Em `rooms/{code}` o `state` é público para qualquer usuário logado, e é o cliente que decide `finished` (`onlineFirebase.ts` `play` faz uma transação só sobre `rev`). As Functions (`functions/`, JS ESM, Node 22, deploy manual) não validam jogadas. A busca de partida está em `game/matchmaking.ts` (lobby/$lang), com bot reserva local em `Player.botRooms`. Os desafios são `challenges/{uid}`, alimentados por `roomNotices`.
- Economia: `features/puzzle/settleSession.ts` (com a proteção `player.duels`/`claimed`), `xpFor` em `game/league.ts` e `syncLeague`. As regras limitam o XP da liga a no máximo 600 por gravação.
- Não há Remote Config. As flags são constantes (`SPANISH_READY`, `ADS_CONFIG`). O conteúdo é publicado por `scripts/publish-content.mjs` e o app por live update (`publish-app.mjs`).
- Dicionários: `scripts/build-dictionary.mjs` (pt VERO, es RLA-ES) e `build-dictionary-en.mjs` (enable1) geram listas que ficam fora do git. A lista pt local tem só palavras de 2 a 7 letras. As listas de bloqueio são `scripts/data/*/evitar.txt`.
- Testes: Vitest + jsdom + RTL em `src/tests/*.test.ts(x)` (setup em `src/tests/setup.ts`) e Playwright em `e2e/` (360×800).

## Arquitetura
Um motor novo e separado, em `src/game/builder/`, sem nenhum import de React. Esse mesmo código roda no cliente, no bot e na Cloud Function, que importa `functions/builder/*` gerado por um script de build (mesmo esquema do `functions/league.js`, que já é usado pelos dois lados).

```
src/game/builder/
  config.ts      BuilderConfig, presets (tutorial/rapida/facil/normal/avancada), pontos e distribuição por idioma, regra de fim
  tiles.ts       Tile {id, letter, points}; LetterBag (embaralhamento com semente, draw/returnTiles/count), conservação
  board.ts       BoardCell {tile?, premium?, premiumUsed}, layout de casas especiais por tamanho, centro
  placement.ts   validatePlacement: mesma linha/coluna, sem buracos, conectada, 1ª jogada no centro, sem sobrescrever
  words.ts       extractWords(board, placed) → palavra principal + cruzadas (≥ minWordLength)
  scoring.ts     scoreMove: letras × 2L/3L, palavra × 2P/3P só em casas novas, bônus de mão cheia
  game.ts        reducer puro: start, play, exchange, pass, resign, timeout → fim (bag_empty | bag_empty_and_rack_empty | bag_empty_final_round), passadas seguidas, tabuleiro cheio, sem jogada possível
  dictionary.ts  interface WordValidator; loader (Hosting → IndexedDB `dictionaries`), hash de versão; política de normalização
  trie.ts        DAWG/trie compacta, só para o bot
  bot.ts         gerador de jogadas (âncoras + cross-checks, estilo Appel–Jacobson), perfis por dificuldade, orçamento de tempo
  invariants.ts  auditTiles(state): tabuleiro + mãos + saco = total
```

- **Público e privado no estado:** `BuilderPublic` (tabuleiro, placar, contagem do saco, tamanho das mãos, turno, rev, última jogada, status) e `BuilderPrivate` (mão por jogador, ordem do saco, semente). Em partida offline os dois ficam juntos na sessão local. Online o privado fica só no servidor.
- **`GameMode = "crossword" | "builder"`:** um campo novo e opcional em sessão, sala, desafio e histórico. Se estiver ausente, vale `crossword`.
- **Política de palavras** (documentada em `dictionary.ts` e nos testes):
  - comparação sem acento e em maiúsculas, com Ç→C e mantendo o Ñ no espanhol (como já faz `normalize`);
  - plurais e verbos conjugados valem (vêm do Hunspell expandido);
  - nomes próprios, siglas e abreviações não valem;
  - palavras do `evitar.txt` ficam de fora;
  - a IA nunca é usada como fonte de validação.

## Etapas (um branch, commits por etapa)

### 1. Fundação: config, saco e tabuleiro
- Criar `config.ts` com todos os valores da tabela do pedido. Pontos das letras em pt conforme o pedido; es e en com tabelas próprias (es tem Ñ). Distribuição de letras por idioma, mirando ~42–45% de vogais, e uma regra de "mão jogável" que, ao sortear, troca mãos com 0 ou 7 vogais. Presets para tutorial 24, rápida 30, fácil 40, normal 70 e avançada 100.
- Implementar `LetterBag`: o total inclui a peça do centro e as duas mãos. Nenhuma operação cria peças.
- Adicionar `featureFlags.ts` com `BUILDER_ENABLED`, que pode ser sobrescrita pelo conteúdo remoto (`content.flags.builder`). Assim dá para ligar e desligar sem publicar um app novo.

### 2. Regras: dicionário, posicionamento, pontuação, turnos e fim
- Script `scripts/build-builder-dict.mjs` (pt, es, en):
  - gera a lista completa de 2 a 15 letras, sem o limite de 7 que a lista pt local tem hoje, e regenera a partir do VERO / RLA-ES / enable1;
  - aplica o `evitar.txt`;
  - grava `public`/Hosting `dict/{lang}-{hash}.txt.gz` e `functions/dict/`;
  - declara a licença em `CREDITS`.
- Loader: baixa uma vez, guarda no IndexedDB (tabela nova no Dexie, numa versão de schema nova e só aditiva), monta um `Set` e, depois disso, funciona offline.
- Reducer `game.ts` com a jogada atômica: se qualquer palavra for inválida, nada muda.

### 3. Interface da partida
- Rota nova `builder/:id` (`isPlayPath` atualizado) e uma página `features/builder/BuilderPage.tsx` que reaproveita `useLetterDrag`, `useTileFlights`, `useRackSlots`, o CSS de peças bege e as casas especiais de `board.css`, os avatares/molduras e o `OpponentAvatar`.
- Componentes:
  - `BuilderBoard`: grade dinâmica com zoom (pinch + botão) e arrasto acima de 9×9;
  - `BagMeter`: ícone de saco e os estados "55/70", "Restam N", "Últimas 7" e "Saco vazio — rodada final";
  - `MovePreview`: "CASA · Palavra válida · +8" ou "Palavra inválida";
  - `BuilderActions`: confirmar, desfazer, embaralhar, trocar (reaproveita o `SwapDialog`), passar e desistir.
- Destaques visuais diferentes para peças temporárias (verde suave), última jogada do adversário (contorno azul), casas especiais e casas disponíveis.
- Tela de resultado no padrão atual de vitória/derrota/empate, com palavras criadas por jogador, a maior palavra, a melhor jogada e as recompensas.
- Textos em `src/i18n/builder.ts` nos três idiomas.

### 4. Bots e tutorial
- `trie.ts` + `bot.ts` rodando num Web Worker (`builder/bot.worker.ts`) para não travar a interface, com limite de tempo e de candidatos configurável por dificuldade:
  - iniciante: palavras curtas, escolhe ao acaso entre as 30% piores;
  - fácil: palavras comuns, até ~60% da melhor jogada;
  - intermediário: a melhor pela pontuação;
  - difícil: pontuação somada ao valor da mão que sobra;
  - especialista: o mesmo, menos a melhor resposta do adversário nas 3 casas especiais mais próximas que a jogada deixa abertas.
- O bot só recebe as informações públicas e a própria mão. Ele troca peças ou passa quando não encontra jogada.
- O elenco atual é reaproveitado: `difficulty → opponent` via `opponents.json` com o campo novo `builderLevel`.
- Tutorial roteirizado (`builder/tutorial.ts`) com saco, mãos e jogada do bot fixos, cobrindo as 5 etapas (CASA, AMOR, casa especial, saco, fim). Pode ser repetido no Casual e no perfil.

### 5. Aventura com duas trilhas
- `src/data/{,en/,es/}builder-levels.json`: 5 fases por mundo, usando os ids reais dos mundos, cada uma com `{board, tiles, difficulty, opponent, premiumLayout}` e a progressão do pedido mapeada para os 10 mundos (vulcao e oceano ocupam os lugares de "Montanhas Geladas"/"Cidade Submersa" conforme os ids existentes).
- `Player.builderStars: Record<levelId, number>`, `builderChestsOpened` e `adventureMode: "crossword" | "builder"` são campos novos e opcionais, com valores padrão em `initialPlayer` e uma migração no `hydrate` que só adiciona. Entram também no `toCloud`/`mergeCloud`.
- O desbloqueio fica numa função pura `isUnlocked(track, stars, level)` usada pelos dois trilhos.
- No `WorldCard`, um seletor compacto `[Palavras Cruzadas | Construtor]` que troca mundo, cena, fase, trilha, contagem "x/50", baú e o botão Continuar. Não mexe na liga nem nas moedas.
- O baú do Construtor é ganho a cada 5 fases da trilha (configurável).

### 6. Casual
- Card "Construtor de Palavras" na aba Casual, abrindo um formulário com: contra bot ou sozinho, tamanho, peças, dificuldade e temporizador.
- No modo solo o objetivo é a maior pontuação, e o recorde é guardado em `player.builderBest`.

### 7. Multiplayer autoritativo
- **Arquitetura definitiva:** a fonte da verdade é o nó autoritativo único `builderGames/{code}`, conforme o ajuste 4. Não existem `builderSecret` nem `builderRacks`, e nada do Construtor é escrito com transação em `rooms/{code}`. O `rooms/{code}` só recebe o resumo derivado com `mode: "builder"` e o preset, para lobby, desafios, push e "Minhas partidas".
- **Formato do nó:**
  - `public` guarda board, scores, bagCount, rackCounts, turn, rev, lastMove, status, dictVersion e finalPhase;
  - `players/{uid}` guarda rack e seq;
  - `secret` guarda bag, seed e appliedMoves;
  - `result` guarda o resultado da partida;
  - `rewards/{uid}` guarda `{coins, xp, outcome, claimId|null}`.
- **Functions novas (onCall)** em `functions/builder.js`:
  - `builderCreate` e `builderJoin`: a semente vem de `crypto.randomBytes`;
  - `builderMove`, `builderExchange`, `builderPass` e `builderResign`;
  - `builderClaim`;
  - os timeouts saem pelo `turnSweep`.
- **Como cada ação é aplicada:** cada ação roda numa única transação sobre `builderGames/{code}`. A Function confere uid, turno, `expectedRev == public.rev` e `seq == players/{uid}.seq + 1`, valida pelo motor compartilhado com a `dictVersion` fixada na partida e aplica tudo de uma vez.
- **Reenvio:** um reenvio com o mesmo `moveId` que ainda está no cache devolve a resposta guardada. Um reenvio antigo, já fora do cache, é recusado porque o `rev` e o `seq` (que só aumentam) já passaram, então nunca roda de novo.
- **Resultado e recompensas na mesma transação:** quando a partida termina, essa mesma transação grava `result` e `rewards/{uid}` com valores calculados no servidor a partir de `builderRewards` do config. Não existe caminho de recompensa fora do nó.
- **Resgate idempotente:**
  - o cliente cria um `claimId`, salva no Dexie como `player.builderPendingClaims[code]` e chama `builderClaim(code, claimId)`;
  - o servidor, em transação, marca `rewards/{uid}.claimId` se estiver vazio, ou devolve os mesmos valores se o `claimId` for igual (se for diferente, recusa);
  - o cliente então credita moedas e XP e grava `builderCredited[code]` num único `update` do player, e só depois limpa o pendente;
  - um pendente que sobrou é refeito no `hydrate` e quando a app volta a ficar ativa;
  - a partida nunca perde o prêmio, o prêmio nunca é pago duas vezes e o cliente nunca define o valor.
  - Limitação que já existe no app e continua: o saldo de moedas mora no aparelho.
- **Regras:**
  - o cliente não tem nenhuma escrita em `builderGames`;
  - leitura de `public` só pelos 2 uids da partida, e de `players/{uid}` só pelo próprio uid;
  - `secret`, `result` e `rewards` não podem ser lidos pelo cliente; a recompensa chega pela resposta do `builderClaim`;
  - em `rooms/{code}` com `mode == builder` o cliente não escreve;
  - as salas clássicas continuam como estão.
- **Busca de partida:** a chave do lobby passa a ser `lobby/$lang/$code` com `mode` e `preset` na entrada. `pickEntry` filtra por modalidade e preset, para que modos diferentes nunca se juntem.
- **Desafios:** convites e desafios passam a levar `mode` e `preset`. `roomNotices`/`challenges` repassam esses campos e os cards mostram um selo com a modalidade. Jogar contra rivais da liga usa o mesmo caminho.
- **Bottom sheet "Jogar agora":** Clássico ou Construtor (Rápida/Normal/Avançada).
- **Reconexão:** a página reconstrói tudo a partir de `builderGames/{code}/public` + `builderGames/{code}/players/{uid}`, então funciona igual em outro aparelho.
- **Bot reserva:** a busca do Construtor que cair para bot roda localmente com o `bot.ts`, como hoje.

### 8. Economia, XP e ligas
- Tabela `builderRewards` no config, com moedas e XP por resultado, não por pontos. O XP por partida fica limitado ao de um duelo clássico (vitória online 120), para não dar vantagem.
- A liquidação reaproveita `settleSession` com a chave `builder:{id}`, valendo `player.duels`/`claimed` uma vez só.
- No competitivo os consumíveis ficam desligados (`config.allowItems = false`). Fora dele, só Mão nova, aplicada como uma troca que preserva o total de peças. Curinga e Kit de Vogais ficam desabilitados no Construtor nesta versão (anotado como pendência).
- O XP da liga continua indo pelo `syncLeague` (limite de 600 por gravação).

## Testes
Os testes novos ficam em `src/tests/builder-*.test.ts(x)`, e os das Functions em `functions/test/` com o emulador do RTDB.
- **Motor:**
  - distribuição inicial e total configurável;
  - reposição normal, reposição parcial e saco vazio;
  - troca;
  - palavras na horizontal, na vertical, cruzadas, ampliadas e múltiplas na mesma jogada;
  - palavras inválidas, jogada desconectada e sobrescrita;
  - multiplicadores (uma vez só), pontuação e bônus de mão cheia;
  - turnos, 4 passadas e as 3 regras de fim;
  - vitória, derrota e empate.
- **Invariante por propriedade:** 1000 partidas bot × bot com semente, auditando a conservação de peças a cada passo.
- **Bot:** só gera jogadas válidas, nunca lê a mão do outro e termina dentro do orçamento de tempo.
- **Interface (RTL):** posicionar, arrastar, desfazer, prévia, medidor do saco, seletor de trilha na home e lembrança do modo escolhido.
- **Migração:** um `Player` antigo hidrata sem perder estrelas, moedas, itens nem partidas. Sala sem `mode` é tratada como clássica.
- **Functions (emulador):**
  - jogada fora do turno;
  - `moveId` repetido;
  - duas jogadas ao mesmo tempo;
  - leitura da mão do outro, de `secret`, `result` e `rewards` (bloqueada pelas regras);
  - resultado gravado uma vez só;
  - reconexão.
- **E2E:** partida casual contra bot em 360×800.
- **Regressão:** `npm test`, `npm run lint`, `npm run build` e `npm run test:e2e`.

## Entrega e verificação
1. `npm test && npm run lint && npm run build`, tudo passando.
2. `preview_start` do app: jogar o tutorial e uma partida casual contra bot em 360×740 e 390×844, conferindo o saco, a prévia e o resultado, com capturas de tela.
3. Emulador do Firebase: duas abas jogando uma partida builder online, simulando queda de conexão e checando que a mão do adversário não pode ser lida.
4. O relatório final segue a seção 25 do pedido e marca como pendente o que não for verificado.

**Publicar fica com você:** o deploy das Functions e das regras, o upload dos dicionários, o `publish-content` e o live update só acontecem com seu ok, porque mexem em produção. A flag `builder` começa desligada.

## Riscos
- Tamanho do PR: são milhares de linhas, e por isso os commits vão separados por etapa.
- Dicionário: o tamanho do pt com palavras longas (estimativa de 3 a 4 MB compactado) e a licença LGPL/MPL do VERO, que pede atribuição e o arquivo de dados separado (é o caso aqui).
- Custo e latência da Function em cada jogada (cold start).
- `OnlinePage.tsx` é grande e compartilhado: a parte do builder vai para componentes próprios, mexendo o mínimo nele.
