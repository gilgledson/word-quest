# Vídeo tutorial narrado — roteiro

Apresentadora: **Lia** (personagem do Google Flow, voz Autonoe personalizada).
Formato: 8 falas de até 8 s (um clipe do Veo cada). A Lia aparece em tela cheia na abertura e no
fechamento e num balão redondo sobre a partida real gravada nas falas 2 a 7.

| # | Tela (partida real) | pt | es | en |
|---|---|---|---|---|
| 1 | Lia em tela cheia | Oi! Eu sou a Lia e vou te mostrar como jogar WordQuest. É rapidinho! | ¡Hola! Soy Lia y te voy a enseñar a jugar WordQuest. ¡Es rapidito! | Hi! I'm Lia, and I'll show you how to play WordQuest. It's quick! |
| 2 | Tabuleiro, destaque nas pistas e setas | O tabuleiro é uma cruzadinha. Cada pista tem uma setinha, que mostra onde vai a resposta. | El tablero es un crucigrama. Cada pista tiene una flechita que muestra dónde va la respuesta. | The board is a crossword. Each clue has a little arrow showing where the answer goes. |
| 3 | "Cai da chuva" → toca A, G, U, A | Olha: "Cai da chuva". A resposta é água. Toque nas letras lá embaixo para colocar nas casas. | Mira: "Cae del cielo cuando llueve". Es agua. Toca las letras de abajo para ponerlas en las casillas. | Look: "Falls as rain". The answer is water. Tap the letters below to place them in the squares. |
| 4 | Toca ✓, pontos sobem | Depois toque em confirmar. Letra certa vale um ponto. Letra errada tira um ponto e volta pra você. | Luego toca confirmar. Letra correcta suma un punto. Letra incorrecta resta un punto y vuelve a ti. | Then tap confirm. A right letter scores a point. A wrong one loses a point and comes back to you. |
| 5 | Rival joga (letras roxas) | Agora é a vez do rival. Vocês jogam um de cada vez, e as letras roxas são dele. | Ahora juega el rival. Juegan por turnos, y las letras moradas son suyas. | Now it's your rival's turn. You take turns, and the purple letters are theirs. |
| 6 | Sua vez de novo: banco O S M A T, só O e S entram em "Plural de o"; M A T ficam | Atenção: nem sempre suas letras formam uma palavra. Use só as que encaixam e guarde o resto pra depois. | Ojo: tus letras no siempre forman una palabra. Usa solo las que encajan y guarda el resto para después. | Heads up: your letters won't always spell a word. Use only the ones that fit and save the rest for later. |
| 7 | Palavras completas (+2, +3) e casas 2×/3× | Casas com dois ou três vezes multiplicam a letra. E quem fecha uma palavra leva todas as letras dela! | Las casillas de dos o tres veces multiplican la letra. ¡Y quien cierra una palabra se lleva todas sus letras! | Squares marked two or three times multiply the letter. And closing a word scores every letter in it! |
| 8 | Lia em tela cheia | Sem letra boa? Use Trocar ou Dica. No fim, quem tiver mais pontos vence. Bora jogar? | ¿Sin buenas letras? Usa Cambiar o Pista. Al final, gana quien tenga más puntos. ¿Vamos a jugar? | No good letters? Use Swap or Hint. In the end, whoever has the most points wins. Let's play! |

Regras conferidas no código (8/12/2026): certa +1, errada −1 e volta ao banco, fechar a palavra
vale todas as letras dela (inclusive as do rival), 2×/3× multiplicam a letra posta na casa, vence
quem tiver mais pontos. A pista e a palavra guiada de es/en seguem a fase 1 de cada idioma
(conferir na gravação e ajustar a fala 3).

## Como refazer

1. **Partida:** com o app rodando (`npm run dev`), `node scripts/gravar-tutorial.mjs <lang> http://localhost:5173 <pasta>/gravacao`
   e depois `ffmpeg -f concat -safe 0 -i frames.txt -vf "fps=30,scale=720:-2,format=yuv420p" -c:v libx264 -crf 20 partida.mp4`
   dentro de `<pasta>/gravacao/<lang>`. O script esconde as orientações do tutorial, desenha os toques e os
   destaques amarelos e grava `eventos.json` com os tempos.
2. **Lia:** projeto no Google Flow com a personagem "Lia" (voz Autonoe personalizada). Vídeo, Elementos,
   9:16, Omni 1.2 Flash, 720p, 8 s, x1 (24 créditos). Comando: `@Lia` + "medium close-up, vertical, facing the
   camera, plain soft cream background, warm studio light, same framing as before. <gesto>, speaking in
   <idioma>, clear and relaxed, natural lip sync: “<fala>” No subtitles, no on-screen text, no background music."
   Baixe as 8 falas como `<pasta>/lia/01.mp4` … `08.mp4`.
3. **Legendas:** `node scripts/legendas-tutorial.mjs <lang> <pasta>/lia/leg-<lang>` (textos em `falas.json`).
4. **Montagem:** `python3 scripts/montar-video-tutorial.py <lang> <pasta>/lia <pasta>/gravacao content/hosting/video/como-jogar-<lang>-v1.mp4`.
5. **App:** acrescente o idioma em `READY` (src/features/puzzle/TutorialVideo.tsx) com a duração. O vídeo vai ao ar
   no próximo deploy do Hosting (`publish-app --deploy` ou `publish-content --deploy`). Um vídeo novo ganha `-v2`
   no nome, porque o Hosting guarda `/video/**` em cache por um ano.

Medição (GA4): `tutorial_video_offer`, `tutorial_video_start`, `tutorial_video_skip_offer`,
`tutorial_video_skip_playing` (com `seconds`), `tutorial_video_complete` e `tutorial_video_error`, todos com `source`
(`first_match` ou `settings`).
