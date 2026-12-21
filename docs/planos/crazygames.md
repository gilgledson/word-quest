# WordQuest na CrazyGames: plano

> Versão 1 (20/12/2026). Nada foi implementado. Requisitos lidos em docs.crazygames.com em 20/12/2026; conferir de novo antes de enviar, porque eles mudam.

## 1. Objetivo
Publicar a versão web do WordQuest no portal **CrazyGames** para:
- trazer jogadores de computador (público mais velho e fiel, bom para o D1);
- encher o **duelo online** (hoje ~78% dos duelos ao vivo são contra o computador);
- gerar receita de anúncios pelo SDK deles, a partir do lançamento completo.

A CrazyGames **não exige exclusividade**: o jogo continua na Google Play e em jogar.wordquest.com.br.

## 2. Como funciona o lançamento

| Etapa | O que acontece | Anúncios/receita |
|---|---|---|
| **QA inicial** | Eles conferem bugs, inglês, originalidade e classificação PEGI 12 | — |
| **Basic Launch** (teste) | Público pequeno por **7 a 21 dias**. Termina com **≥ 7 dias e ≥ 500 partidas**; sem as 500, termina sozinho em 21 dias. Dá para reiniciar 1 vez, nos primeiros 7 dias | **Desligados** |
| **Avaliação** | Comparam com outros jogos: **tempo de jogo, retenção, conversão para jogar e CTR da capa**. Sem números mínimos publicados | — |
| **Full Launch** | Só para quem passa no teste: integração completa do SDK | Ligados (só pelo SDK deles) |

- **Pagamento:** pela Tipalti, mensal, a partir de **€ 100** acumulados. É preciso preencher os dados de cobrança no Developer Portal **antes** de enviar.
- **Divisão da receita:** não aparece nas páginas lidas; está no contrato (`developer_terms_20250818.pdf`). **Ler antes de enviar.**
- **Quem não passa no teste:** só pode reenviar como jogo novo, com melhorias grandes. Por isso vale caprichar na primeira impressão.

## 3. Requisitos que nos afetam

### Técnicos
- Total ≤ **250 MB** e ≤ **1.500 arquivos**.
- Download inicial ≤ **50 MB** (≤ 20 MB para entrar na home do celular deles).
  - Com o SDK, conta até o primeiro `gameplayStart`.
  - Hoje o `dist` tem ~28 MB, 17 MB só de arte.
- **Só caminhos relativos.**
- Funcionar no **Chrome e no Edge**. Se for mal no Safari, eles desligam o jogo nesse navegador.
- **Desktop em paisagem (16:9)** e legível com devicePixelRatio 1 nestes tamanhos:
  - janela: 907×510, 1216×684, 1077×606 e **821×462**;
  - tela cheia: 1366×768, 1920×1080, 1536×864 e 1280×720;
  - celular 800×450 e tablet 1080×607.
- Mouse e teclado. Toque só se o jogo também for liberado para celular, e aí com `user-select: none` no `body`.
- Áudio no iOS: chamar `audioContext.resume()` dentro de um toque.
- Aviso simples de Termos e Privacidade para jogador novo, porque coletamos dados além do SDK (Firebase, GA4). Sem janela bloqueando.

### Conteúdo
- **Inglês obrigatório.** Idioma pelo `systemInfo.locale` do SDK (ou pelo navegador), com inglês se não reconhecer.
- **Sem botão próprio de tela cheia**: a tela cheia é deles.
- **Sem links para outros jogos e plataformas.** Link da App Store ou da Play nunca dentro do jogo (vai nos campos do Developer Portal). Link de comunidade só no menu, e nunca para uma versão jogável na web.
- **Entrar jogando em até 1 clique.**
- Público 13+ e PEGI 12.
- Chat permitido, desde que dê para desligar (`disableChat`) e tenha filtro de palavrões. As mensagens rápidas do duelo são frases prontas.
- Conteúdo gerado por usuário precisa de moderação.

### Contas
- **Todos precisam poder jogar como visitante.**
- **Login externo (Google, Facebook, e-mail) é proibido.** No lançamento completo, a conta CrazyGames entra sozinha e não pode haver "sair".
- O progresso fica no **Data module** do SDK, de preferência.

### Anúncios (só no lançamento completo)
- **Só pelo SDK da CrazyGames**: proibidas outras redes e anúncios externos.
- **Anúncio entre partidas (midgame):** no máximo 1 a cada 3 minutos, controlado por eles. Nunca em botões de navegação nem durante a jogada. O jogo pausa e silencia até `adFinished` ou `adError`.
- **Vídeo premiado:**
  - opcional e com alternativa (moedas);
  - não em sequência e não na tela de jogo ativa;
  - nunca recompensar se der `adError`.
- **Banners:** só em telas que ficam abertas ≥ 5 s, no máximo 2 por tela, fora da jogada.
- **Bloqueador de anúncios:** nunca bloquear o jogador. Dá para desligar algo, avisando sem janela.

### Compras
- **Só por convite**, só no lançamento completo, via Xsolla e só para quem tem conta logada. **Fora do escopo.**

## 4. Como está o jogo hoje

| Ponto | Situação | Arquivos |
|---|---|---|
| Caminhos fixos `/art/...`, `/audio/...`, `/icon...` | **160 ocorrências** | espalhados em `src/` |
| Roteador `BrowserRouter` (depende do endereço da página) | Quebra dentro do iframe deles e ao recarregar | `src/main.tsx` |
| Service worker (`vite-plugin-pwa`) | Arriscado no iframe (arquivos velhos) | `vite.config.ts` |
| Links para Play, site e "baixe o app" | Em 10 arquivos | `UpdateNudge.tsx`, `dailyShare.ts`, `online.ts` (link do convite), `WebAppBar.tsx`, `review.ts`, `links.ts`, `webAnalytics.ts`, `adsConfig.ts`, `telemetry.ts`, `firebaseConfig.ts` |
| Login com Google (flags `googleLink`/`googleSignIn`) | Proibido | `AccountCard.tsx`, `featureFlags.ts` |
| Compras (pacotes, Plus, Sem anúncios, oferta de início) | Proibidas no teste | `Shop.tsx`, `billing.ts`, ofertas na home |
| Vídeo premiado (Appodeal/AdMob/simulador) | No teste não pode haver botão sem efeito | `RewardedButton.tsx`, `HomeCards.tsx`, `NoCoinsSheet.tsx` |
| Duelo exige avisos (`flags.pushGate`) | Os avisos não funcionam no iframe | `DuelPushGate.tsx` |
| "Crie seu tema" (IA, texto livre) | Conteúdo gerado por usuário | `temaIA` |
| Idioma | Já tem en/pt/es, falta escolher pelo navegador ou SDK | `src/i18n` |
| Tela de computador 16:9 | **Refatoração do dono em andamento** | — |
| Botão próprio de tela cheia | Não encontrado (`requestFullscreen` não aparece em `src`) | — |
| Primeira partida | Já abre direto na fase 1 (`first_autostart`) | — |

## 5. Arquitetura proposta
- **Um build só da web, com destino:** `VITE_PLATFORM=crazygames` (padrão: `web`).
  - Novo `src/services/platform.ts` com `isCrazyGames()`.
  - O app Android e o site continuam iguais.
- **Recursos com `import.meta.env.BASE_URL`** e `base: "./"` no build CrazyGames: uma função `asset("art/...")` no lugar dos 160 caminhos fixos. Vale para todos os destinos, sem mudar nada no app.
- **Roteador:** `MemoryRouter` (ou `HashRouter`) só no build CrazyGames.
- **Sem PWA** no build CrazyGames.
- **Desligar por plataforma**, num único lugar (`platform.ts`), em vez de espalhar `if`:
  - links externos;
  - login Google;
  - compras;
  - vídeo premiado (até a fase 2);
  - exigência de avisos no duelo;
  - tema com IA;
  - convite para atualizar.
- **Script** `npm run build:crazygames`, que gera um `.zip` pronto para enviar.
- **Medição:** GA4 com `platform=crazygames` nos eventos, para comparar o D1 com o app e a web.

## 6. Fase 1: Basic Launch (sem SDK obrigatório)
1. `platform.ts`, `asset()` e `base: "./"`, trocando os 160 caminhos fixos (vale para todos os destinos).
2. Roteador em memória e sem service worker no build CrazyGames.
3. Esconder links externos, login Google, compras, Plus, Sem anúncios, oferta de início, convite para atualizar e tema com IA.
4. Esconder o vídeo premiado. Sem vídeo, a **dica grátis** (1 por partida) continua valendo.
5. Duelo sem a exigência de avisos. O convite do duelo sem link externo: código da sala para digitar, até a fase 2.
6. Idioma pelo navegador, com inglês se não reconhecer.
7. Aviso curto de Termos e Privacidade para jogador novo.
8. **Layout 16:9 de computador**: refatoração do dono. Conferir nos 10 tamanhos da seção 3.
9. Opcional, mas recomendado: SDK mínimo só com `gameplayStart` / `gameplayStop`, que deixa a medição do download inicial mais justa.
10. Carregar a arte do mundo aos poucos, para entrar jogando mais rápido.
11. `npm run build:crazygames` e teste no **QA Tool** da CrazyGames (Developer Portal).
12. Capa, ícone, descrição em inglês, links da loja nos campos do portal e dados de cobrança. **Enviar.**

**Esforço estimado:** 3 a 5 dias, sem contar o layout de computador.

## 7. Fase 2: Full Launch (só se passar no teste)
1. **SDK completo:**
   - `gameplayStart`/`Stop` em todo começo e pausa;
   - `loadingStart`/`Stop`;
   - `happytime` em vitórias especiais;
   - respeitar `muteAudio` e `disableChat`.
2. **Anúncios do SDK:**
   - vídeo premiado no lugar do Appodeal (mesmos lugares: dica, fim do duelo, loja);
   - anúncio entre partidas, respeitando os 3 minutos.
3. **Progresso** no Data module (ou na nossa nuvem, ligada à conta CrazyGames).
4. **Conta CrazyGames:**
   - entrada automática;
   - nome e avatar deles no duelo e na liga;
   - token JWT conferido no servidor (Functions).
5. **Convite do duelo** pelo link de convite e de sala do SDK, e duelo online na página de multiplayer deles.
6. **Bloqueador de anúncios:** o jogo segue normal e o vídeo some, com aviso.
7. Banners: avaliar só depois, em telas como o resultado.

**Esforço estimado:** 1 a 2 semanas.

## 8. Riscos
- **Não passar no teste:** só daria para reenviar como jogo novo. Mitigação: polir a primeira partida e o layout de computador antes de enviar.
- **Duelo online com pouca gente** no começo: o "Me avise" e o computador cobrem.
- **Inglês:** é o idioma principal deles, e o nosso conteúdo em inglês tem menos revisão que o pt. Revisar as primeiras fases em en.
- **Receita:** divisão ainda desconhecida (ler o contrato).
- **Duas economias:** as moedas do portal ficam separadas das do app, porque o progresso e a conta também ficam separados.
- **Manutenção:** um destino a mais no build. Mitigação: uma flag só e o mesmo código.

## 9. Decisões do dono
1. Ler e aceitar o contrato de desenvolvedor e preencher os dados de cobrança (Tipalti). **É o dono quem faz.**
2. Lançar só para computador no começo, ou também para celular (exige ≤ 20 MB e toque)?
3. O duelo online entra já no teste, ou só a Aventura?
4. Progresso do portal separado do app (recomendado na v1) ou ligado depois pela conta?
5. Nome e capa na CrazyGames: "WordQuest: Crossword Duel" ou outro?
6. Em qual branch está a refatoração de computador, para a fase 1 partir dela ou juntar depois?
