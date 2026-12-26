# Dicionários do Construtor de Palavras: fontes, licenças e obrigações

O Construtor valida as palavras com um dicionário por idioma, publicado no Firebase Hosting em
`/dict/<idioma>/<versão>.dawg` (um DAWG binário, ver `src/game/builder/dawg.ts`) e baixado pelo app
na primeira partida. A Cloud Function usa o mesmo arquivo (`functions/dict/`). Nenhuma IA generativa
é usada para validar palavras.

| Idioma | Fonte                                                                                                                 | Licença                              | Formas (2–15 letras) | Arquivo                    |
| ------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | -------------------- | -------------------------- |
| pt     | VERO 3.2 (pt_BR), Raimundo Santos Moura e comunidade LibreOffice — github.com/LibreOffice/dictionaries, pasta `pt_BR` | LGPLv3 ou MPL (à escolha)            | 2.194.620            | ~1,7 MB (~1,1 MB com gzip) |
| es     | RLA-ES (es_MX), Santiago Bosio e colaboradores — mesma origem, pasta `es`                                             | GPLv3, LGPLv3 ou MPL 1.1 (à escolha) | 486.409              | ~0,4 MB                    |
| en     | ENABLE (enable1.txt) — github.com/dolph/dictionary                                                                    | Domínio público                      | 168.506              | ~0,5 MB                    |

## Obrigações e como são cumpridas

- **Arquivo de dados separado do app.** As listas derivadas do VERO e do RLA-ES são distribuídas como
  um arquivo de dados próprio (o `.dawg`), baixado à parte, e não são compiladas no código do app. Usamos
  essas obras sob a **MPL** (que as duas oferecem), cujas obrigações valem para o próprio arquivo:
  manter o aviso de licença e informar onde obter a forma-fonte.
- **Aviso e fonte.** A tela de Créditos do app e este documento citam os autores, as licenças e o
  endereço da fonte (o repositório do LibreOffice). O arquivo publicado é derivado mecanicamente da
  fonte por `scripts/build-dictionary.mjs --max 15` + `scripts/build-builder-dict.mjs`, ambos neste
  repositório: qualquer pessoa pode regenerá-lo.
- **Modificações.** A transformação só (1) expande os afixos do Hunspell, (2) tira acentos (mantendo o
  Ñ), (3) descarta nomes próprios/siglas (entradas com maiúscula) e uma lista curta de palavrões, e (4)
  grava num DAWG. Essas mudanças ficam documentadas nos próprios scripts.
- **ENABLE:** domínio público, sem obrigações.
- **Grammalecte (francês):** dicionário ortográfico francês de Olivier R. e colaboradores
  (grammalecte.net), arquivos `fr.dic`/`fr.aff` de `fr_FR/dictionaries` em
  github.com/LibreOffice/dictionaries. Licença **MPL 2.0**: o arquivo derivado (lista e DAWG) segue a
  mesma licença e é distribuído como arquivo de dados à parte; o crédito está na tela de créditos do
  jogo. No francês também se abrem as ligaduras (Œ→OE, Æ→AE), e as palavras de 2 e 3 letras são só as
  da lista curada (`scripts/data/builder-curtas.json`), porque o dicionário traz muitas unidades e
  abreviações curtas.
- **Versionamento:** as listas derivadas e os `.dawg` não entram no git (`.gitignore`), como já era o
  caso das listas usadas para gerar as fases.

## Política de palavras (igual no app e no servidor)

- Maiúsculas/minúsculas tanto faz; acentos e cedilha são ignorados (Á→A, Ç→C); o Ñ do espanhol é uma
  letra própria, com peça própria.
- Plurais, femininos e verbos conjugados valem (vêm da expansão do Hunspell/ENABLE).
- Nomes próprios, siglas e abreviações não valem.
- Palavrões e ofensas (listas `BLOCKED` dos geradores) ficam de fora. A lista `evitar.txt` das fases
  **não** é aplicada aqui: ela evita palavras como respostas de pistas, mas são palavras válidas, e o
  jogador não pode ter uma palavra existente recusada só por não estar nas listas do modo clássico.
- Cada partida guarda a versão do dicionário com que começou (`dictVersion`); versão nova só vale para
  partidas novas, e a antiga fica guardada no aparelho e disponível na Function enquanto houver partida
  usando.

## Como gerar e publicar (passo manual, só com autorização)

```sh
# fontes baixadas FORA do projeto (pt_BR.dic/.aff, es_MX.dic/.aff, enable1.txt)
node scripts/build-dictionary.mjs --max 15 <pt_BR.dic> <pt_BR.aff> /tmp/pt-15.txt
node scripts/build-dictionary.mjs --lang es --max 15 <es_MX.dic> <es_MX.aff> /tmp/es-15.txt
node scripts/build-dictionary-en.mjs --max 15 <enable1.txt> /tmp/en-15.txt
node scripts/build-dictionary.mjs --lang fr --max 15 <fr.dic> <fr.aff> /tmp/fr-15.txt
node scripts/build-builder-dict.mjs --lang pt /tmp/pt-15.txt   # idem es, en, fr
firebase deploy --only hosting,functions                       # publica /dict e a Function
```
