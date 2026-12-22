# Testes de responsividade e regressão visual

Impedem que um problema como o tabuleiro de 22/12/2026 (casas de 5px no quadro 585×344 da Playgama)
volte à produção. Rodam nos **pacotes prontos**, não no servidor de desenvolvimento, e abrem o jogo num
iframe de outra origem, como GamePix, Playgama e CrazyGames.

## O que é testado

| Arquivo (`e2e-responsivo/`) | O que garante |
| --- | --- |
| `tabuleiro.spec.ts` | Partida nos 4 pacotes × 12 resoluções + 585×344: casas grandes, nada cortado, coberto ou sobreposto |
| `telas.spec.ts` | Início, Casual, Diário, Loja, Livro, Perfil e Torre: sem rolagem lateral, todo botão alcançável |
| `primeira-partida.spec.ts` | Jogador novo: tutorial e primeira partida até o resultado, em todos os tamanhos |
| `redimensionar.spec.ts` | O iframe muda de tamanho no meio da jogada e do tutorial; o celular gira |
| `limites.spec.ts` | Um pixel antes e depois de cada breakpoint, e uma varredura de larguras |
| `visual.spec.ts` | Comparação com as imagens de `e2e-responsivo/referencias` |

Os mínimos ficam em `apoio/medidas.ts`: casa de 34px, tabuleiro com 55% da largura ou da altura do
quadro, controle da partida com 22px. Em quadros deitados menores que 585×344 valem 30px e 18px.

Tudo é fixo: data (11/11/2026), sorteio, progresso do jogador, movimento reduzido. A internet fica
bloqueada e os SDKs da GamePix e da CrazyGames são de mentira. O Bridge da Playgama é o verdadeiro, que
vai dentro do pacote; sem o portal em volta, ele roda no modo de teste dele.

As janelas médias (640×480 a 779×675 deitadas; 600×700 e 768×1024 em pé) têm layout próprio, em
`src/app/styles/side-panel.css`, e entram nos testes por `MEDIAS` (`apoio/tamanhos.ts`).

## Rodar

```bash
npm run build:responsivo
```

Gera os quatro pacotes (precisa de internet: os dicionários vêm do Hosting). Repita sempre que mexer em
`src/`; se esquecer, o teste avisa que o pacote está velho.

```bash
npm run test:responsivo
```

Layout, em qualquer sistema. Para um pedaço só: `npm run test:responsivo -- limites -g "599"`.

```bash
npm run test:visual
```

Comparação de imagens. Usa o Docker, porque as letras saem diferentes em cada sistema.

```bash
npm run report:responsivo
```

Abre o relatório HTML da última execução, com captura e trace do que falhou. O da comparação de
imagens, com as diferenças, é outro:

```bash
npm run report:visual
```

Outras opções:

- `DIR_PLAYGAMA=/pasta`: testa outro pacote, como o zip que está no ar, já aberto numa pasta
  (também `DIR_GAMEPIX`, `DIR_CRAZYGAMES`, `DIR_WEB`).
- `PORTA_RESPONSIVO=4280`: outra porta (usa três seguidas), para rodar duas cópias ao mesmo tempo.

## Quando uma imagem muda

1. Abra o relatório (`npm run report:visual`) e compare **Expected**, **Actual** e **Diff**.
2. Se a mudança **não** era a intenção, é regressão: corrija o jogo.
3. Se era, regrave e confira cada imagem alterada antes do commit:

```bash
npm run test:visual:atualizar
```

As imagens novas vão no mesmo PR da mudança; no GitHub, a aba _Files changed_ mostra antes e depois.
Só as que mudaram são regravadas. Nunca regrave só para o teste passar.

Tela nova ou `@playwright/test` atualizado também pedem `test:visual:atualizar`. Na atualização, mude
junto a versão da imagem em `.github/workflows/responsivo.yml`.

## No GitHub

`.github/workflows/responsivo.yml` roda em todo PR e na `main`, ao lado do CI de sempre (Vitest, lint,
e2e). O relatório fica no artefato **relatorio-responsividade** da execução. A atualização ao vivo
também passa por ele antes de publicar.

Os pacotes dos portais são enviados à mão: gere o zip a partir da `main` com o workflow verde.

### Bloquear o merge

O GitHub só bloqueia se a `main` exigir as checagens `check` e `Responsividade`. Faça isso uma vez,
**depois** que este workflow estiver na `main`: antes disso, os outros PRs ficariam presos esperando
uma checagem que eles não têm.

```bash
gh api -X POST repos/gilgledson/word-quest/rulesets --input .github/regra-main.json
```
