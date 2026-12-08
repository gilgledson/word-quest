# Vídeo tutorial narrado — roteiro

Apresentadora: **Lia** (personagem do Google Flow, voz Autonoe personalizada).
Formato: 10 falas de até 8 s (um clipe do Veo cada). A Lia aparece em tela cheia na abertura e no
fechamento e num balão redondo sobre a partida real gravada nas falas 2 a 9.

| # | Tela (partida real) | pt | es | en |
|---|---|---|---|---|
| 1 | Lia em tela cheia | Oi! Eu sou a Lia e vou te mostrar como jogar WordQuest. É rapidinho! | ¡Hola! Soy Lia y te voy a enseñar a jugar WordQuest. ¡Es rapidito! | Hi! I'm Lia, and I'll show you how to play WordQuest. It's quick! |
| 2 | Tabuleiro, destaque nas pistas e setas | O tabuleiro é uma cruzadinha. Cada pista tem uma setinha, que mostra onde vai a resposta. | El tablero es un crucigrama. Cada pista tiene una flechita que muestra dónde va la respuesta. | The board is a crossword. Each clue has a little arrow showing where the answer goes. |
| 3 | "Cai da chuva" → toca A, G, U, A | Olha: "Cai da chuva". A resposta é água. Toque nas letras lá embaixo para colocar nas casas. | Mira: “De la oveja”. La respuesta es LANA. Toca las letras de abajo para ponerlas en las casillas. | Look: “Small fruit pie”. The answer is TART. Tap the letters below to place them in the squares. |
| 4 | Toca ✓, pontos sobem | Depois toque em confirmar. Letra certa vale um ponto. Letra errada tira um ponto e volta pra você. | Luego toca confirmar. Letra correcta suma un punto. Letra incorrecta resta uno y vuelve a ti. | Then tap confirm. A right letter scores a point. A wrong one loses a point and comes back to you. |
| 5 | Rival joga (letras roxas) | Agora é a vez do rival. Vocês jogam um de cada vez, e as letras roxas são dele. | Ahora juega el rival. Juegan por turnos, y las letras moradas son suyas. | Now it's your rival's turn. You take turns, and the purple letters are theirs. |
| 6 | Sua vez de novo: banco O S M A T, só O e S entram em "Plural de o"; M A T ficam | Atenção: nem sempre suas letras formam uma palavra. Use só as que encaixam e guarde o resto pra depois. | Ojo: tus letras no siempre forman una palabra. Usa solo las que encajan y guarda el resto. | Heads up: your letters won't always spell a word. Use only the ones that fit and save the rest. |
| 7 | 3ª vez: pista "Bebê de mosca" acesa, banco A A I R V (sem L) | Olha a pista: "Bebê de mosca". Eu sei que é LARVA, mas não tenho o L para completar. | Mira la pista: “En este momento”. Sé que es AHORA, pero no tengo la A para completarla. | Look at this clue: “Stretch to”. I know it's REACH, but I don't have the A and the C. |
| 8 | Arrasta A R V A para LARVA e I para VISTA ("Paisagem"), confirma | Então eu jogo as letras que tenho, até em duas palavras de uma vez, e confirmo. Cada letra certa vale ponto! | Entonces juego las letras que tengo, incluso en dos palabras a la vez, y confirmo. ¡Cada letra correcta suma! | So I play the letters I have, even in two words at once, and confirm. Every right letter scores! |
| 9 | Rival põe o L, fecha LARVA (+5); depois casas 2×/3× | Viu? O rival fechou LARVA e levou a palavra inteira! E as casas 2× e 3× multiplicam a letra. | Cuidado: quien cierra una palabra se lleva todas sus letras. Y las casillas 2× y 3× multiplican la letra. | Careful: whoever finishes a word takes all its letters. And 2× and 3× squares multiply the letter. |
| 10 | Lia em tela cheia | Sem letra boa? Use Trocar ou Dica. No fim, quem tiver mais pontos vence. Bora jogar? | ¿Sin buenas letras? Usa Cambiar o Ayuda. Al final, gana quien tenga más puntos. ¡A jugar! | No good letters? Use Swap or Hint. In the end, whoever has the most points wins. Let's play! |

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
   Baixe as 10 falas como `<pasta>/lia/01.mp4` … `10.mp4`. A cena das falas 7 a 9 depende do banco da 3ª vez: confira as casas em `INCOMPLETA` (scripts/gravar-tutorial.mjs) para cada idioma.
3. **Legendas:** `node scripts/legendas-tutorial.mjs <lang> <pasta>/lia/leg-<lang>` (textos em `falas.json`).
4. **Montagem:** `python3 scripts/montar-video-tutorial.py <lang> <pasta>/lia <pasta>/gravacao content/hosting/video/como-jogar-<lang>-v1.mp4`.
5. **App:** acrescente o idioma em `READY` (src/features/puzzle/TutorialVideo.tsx) com a duração. O vídeo vai ao ar
   no próximo deploy do Hosting (`publish-app --deploy` ou `publish-content --deploy`). Um vídeo novo ganha `-v2`
   no nome, porque o Hosting guarda `/video/**` em cache por um ano.

Medição (GA4): `tutorial_video_offer`, `tutorial_video_start`, `tutorial_video_skip_offer`,
`tutorial_video_skip_playing` (com `seconds`), `tutorial_video_complete` e `tutorial_video_error`, todos com `source`
(`first_match` ou `settings`).
