# Ranking do desafio diário

Aprovado pelo dono em 15/12/2026: prêmio 60/40/20, sem mínimo de jogadores, aviso (push) para todos que jogaram.

## Regras
- **Pontos:** o placar do jogador no duelo do diário: 1 por letra certa, o extra das casas 2×/3×, o resto da palavra ao fechá-la e −1 por letra errada. A letra da Dica não pontua.
- **Só a primeira partida do dia vale.** É a que começa com a semente do próprio dia (`daily:<data>:<nível>`): a mesma grade, o mesmo rival e as mesmas peças para todos do idioma. O "Jogar de novo" é treino.
- **Desempate:** a partida mais curta, medida pelo servidor, e depois quem terminou antes.
- **Um ranking por idioma** (pt, es e en).
- **Quando fecha:** o português à meia-noite de Brasília. Inglês e espanhol usam o fuso do aparelho, então fecham às 12:00 UTC do dia seguinte. A Function `dailyRankClose` roda às 03:05 e às 12:05 UTC.
- **Prêmio:** 60, 40 e 20 moedas para o pódio, com pontos acima de 0 e o Play Games conectado. Quem está no pódio sem Play Games fica no lugar, sem as moedas, e o app explica por quê. O app paga uma vez ao ler `dailyRankResult` (`coins_flow` com origem `ranking_diario`).
- **Aviso:** todo mundo que jogou recebe a posição de ontem e o convite para o desafio de hoje.

## Contra trapaça
O app não grava no ranking: as regras do RTDB só permitem a leitura.
- `dailyStart` registra o começo da partida pelo relógio do servidor, uma vez por dia.
- `dailyFinish` recusa:
  - partida sem início registrado;
  - partida repetida;
  - partida com menos de 45 s;
  - pontos fora de 0 a 320 (5 por casa numa grade 8×8);
  - dia que não está em andamento.
- O pódio de cada dia fica em `dailyRankAudit` para o dono conferir.
- **Limite:** o servidor não refaz a partida. Se aparecer trapaça, a fase 2 é refazer as jogadas nas Functions, como no Construtor.

## Medição (GA4)
- `daily_rank_view`: `source` = diario, resultado ou lista.
- `daily_rank_submitted`: score, rank, size e rank_lang.
- `daily_rank_rejected`: reason e score.
- `daily_rank_result_seen`: rank, size, coins e no_play.
- `daily_rank_play_today`.
- `coins_flow` com origem `ranking_diario`.

## Ordem para publicar
1. Regras do RTDB (com os índices `dailyRank/.../score` e `playLinks/uid`).
2. As Functions `dailyStart`, `dailyFinish` e `dailyRankClose`.
3. Atualização ao vivo do app.

Chave de emergência: `flags.dailyRank: false` no `content/flags.json`.
