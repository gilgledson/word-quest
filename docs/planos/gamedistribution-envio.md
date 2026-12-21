# GameDistribution: envio do WordQuest

Preparado em 21/12/2026. A GameDistribution (Azerion) distribui jogos HTML5 para centenas de sites
parceiros e paga parte da receita dos anúncios do SDK dela. Não pede exclusividade (conferir nos
termos), então convive com a CrazyGames.

## O que já está pronto no código (branch `gamedistribution`)

- Build próprio: `npm run build:gamedistribution` gera `dist-gamedistribution/` e
  `wordquest-gamedistribution.zip` (index.html na raiz, caminhos relativos, sem service worker).
- `VITE_PLATFORM=gamedistribution` (`.env.gamedistribution`) liga as mesmas regras do portal
  CrazyGames (`isPortal()` em `src/services/platform.ts`): sem links para fora, sem login Google,
  sem compras, sem vídeo premiado do app, sem avisos do navegador, sem "Crie seu tema" (IA), aviso
  de privacidade e navegação na memória.
- SDK (`src/services/gameDistribution.ts`), conforme a wiki oficial
  (github.com/GameDistribution/GD-HTML5/wiki):
  - `window.GD_OPTIONS` com o `gameId` antes do script `html5.api.gamedistribution.com/main.min.js`,
    carregado uma vez, no início;
  - anúncio (`gdsdk.showAd()`) ao entrar numa partida, que sempre vem de um toque (Jogar, Próxima
    fase, Revanche), só depois de `SDK_READY`; o SDK controla o intervalo;
  - em `SDK_GAME_PAUSE` a música e os efeitos param; em `SDK_GAME_START` voltam.
- Testes: `src/tests/gamedistribution.test.ts`.
- Conferido 21/12 com um id falso: o SDK carrega, consulta o jogo pelo id e o jogo roda normal.

## O que falta (dono)

1. Criar a conta de desenvolvedor em developer.gamedistribution.com (Azerion Connect) e aceitar
   os termos. Ler nos termos: divisão da receita, exclusividade e regras sobre serviços externos
   (o duelo online usa o Firebase) e compras.
2. Criar o jogo no painel (nome WordQuest) e copiar o **Game ID**.
3. Cadastrar o pagamento no painel (como na Tipalti da CrazyGames).

## O que falta (Claude, depois do Game ID)

1. Pôr o Game ID em `.env.gamedistribution` (`VITE_GD_GAME_ID=`) e gerar o zip.
2. Subir o zip no painel (o dono arrasta, se o limite do upload pelo navegador bloquear).
3. Abrir o jogo pelo botão de teste do painel e assistir ao pre-roll de teste inteiro: é o que
   ativa o SDK. A ativação pode levar até 2 semanas.
4. Preencher os detalhes em inglês (obrigatório) com os textos de `docs/planos/crazygames-envio.md`,
   categoria Puzzle/Word, as capas de `docs/crazygames/capas/` (conferir os tamanhos pedidos no
   painel) e o vídeo, se houver campo.
5. Marcar "rewarded ads" no painel só quando houver vídeo premiado pelo SDK deles (fase 2).

## Fase 2 (depois de aprovado)

- Vídeo premiado pelo SDK (`gdsdk.showAd("rewarded")`, recompensa só no
  `SDK_REWARDED_WATCH_COMPLETE`) no lugar do vídeo do app: dicas, troca de letras, moedas.

## GameMonetize (mesmo build, `npm run build:gamemonetize`)

- Jogo criado em 21/12/2026 como **WordQuest Crossword** (o nome "WordQuest" já existe no catálogo
  deles, página vazia `wordquest-game`); painel: gamemonetize.com/account/editgame.php?id=99474.
- Game ID em `.env.gamemonetize`. Zip na raiz com index.html (`~/Desktop/wordquest-gamemonetize.zip`).
- Passos no painel: subir o zip → Verify Game (abrir no iframe e ver um anúncio inteiro) →
  preencher nome, 2+ categorias (Puzzle, Hypercasual), tags (Word, Letters, Puzzle, Quiz, Brain),
  largura/altura, "Optimized for Mobile", descrição (até 1000) e controles, imagens .jpg 512×384,
  512×512 e 512×340 → Request activation. Receita: 45% para o desenvolvedor, Net 30, PayPal (mín. US$ 30).
