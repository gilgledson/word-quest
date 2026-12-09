# Plano: WordQuest Plus, "Sem anúncios" e mais ganhos de moedas

Plano de 7/12/2026. O dono escolheu fazer os dois juntos (Sem anúncios + Plus). Fase 1 e fase 2 implementadas na branch `plus-sem-anuncios`, com os padrões abaixo:

- preços da tabela;
- benefícios do Plus como listados, menos avatar/moldura exclusivos e protetor da sequência, que ficam para depois (precisam de arte e do PR #93);
- teste grátis de 3 dias;
- missões diárias depois.

## Onde estamos

- **Anúncios:**
  - Vídeo premiado opcional (50 moedas).
  - Tela cheia a cada 2 partidas, até 4 por dia, com pelo menos 3 min entre um e outro.
  - Rende pouco: cerca de US$ 0,15 por dia no AdMob.
- **Compras:** 4 pacotes de moedas consumíveis (oferta de início, 400, 1.000 e 2.500). Nenhuma compra real até agora.
- **Código de pagamento:**
  - O `BillingPlugin` só fala com produtos `INAPP` e sempre consome a compra.
  - A Function `coinPurchase` (functions/iap.js) só confere produtos únicos.
  - Assinatura e "Sem anúncios" (compra que não se consome) **precisam de código nativo novo, ou seja, uma versão nova na Play**.

## O que vender

### 1. "Sem anúncios": compra única, para sempre

- **Tira:** o vídeo de tela cheia entre partidas.
- **Mantém:** o vídeo premiado opcional, porque é o jogador quem escolhe ver para ganhar moedas.
- **Brinde:** +300 moedas e a moldura "Apoiador".
- **Para quem é:** quem se incomoda com anúncio e não quer assinatura.

### 2. WordQuest Plus: assinatura mensal ou anual

| Benefício | Grátis | Plus |
|---|---|---|
| Vídeo de tela cheia entre partidas | sim | **não** |
| Moedas do vídeo premiado (5/dia) | vendo o vídeo | **pegar sem vídeo** |
| Moedas por vitória | 30 (10 depois da 10ª do dia) | **+50%** (45, e 15 depois da 10ª) |
| Recompensa diária | 10…100 | **dobrada** |
| Dica | 20/40/80 | **1ª dica de cada partida grátis** |
| Protetor da sequência 🔥 | comprado | **1 por semana grátis** |
| Avatar e moldura exclusivos | — | **enquanto assinar** |
| Selo "Plus" no perfil e no duelo | — | sim |

- **Teste grátis:** 3 dias, uma vez por conta. A Play cuida disso com uma "oferta".
- **Equilíbrio com a economia nova:**
  - O Plus ganha mais, mas continua com o teto de 10 vitórias pagas por dia.
  - Os preços da loja não mudam.
  - Um assinante ativo ganha cerca de 2× o jogador grátis. Isso ainda deixa os cosméticos de 600–1.000 moedas como meta de alguns dias, não de horas.

### 3. Mais ganhos de moedas (para todos, ajuda a vender)

- **Missões diárias:** 3 por dia (ex.: "forme 3 palavras de 6 letras", "vença 2 duelos"), 20 moedas cada, e um baú de 50 quando fizer as três. Dá motivo para voltar.
- **Vídeo premiado mais visível:** hoje só ~2% tocam no botão. Ideias:
  - Oferta de "dobrar as moedas" logo na vitória, já existente, mais visível.
  - "Baú grátis a cada 4 h": abre com vídeo, e o Plus abre sem vídeo.
- **Os pacotes de moedas passam a mostrar o Plus** como alternativa ("ganhe +50% para sempre").

## Preços sugeridos

| Produto | Brasil | LatAm (aprox.) | Índia |
|---|---|---|---|
| Sem anúncios (único) | R$ 9,99 | ~R$ 5 (MXN 20, ARS 1.400) | ₹49 |
| Plus mensal | R$ 6,99 | ~R$ 4 | ₹29 |
| Plus anual | R$ 39,99 (≈ 52% de desconto) | ~R$ 24 | ₹199 |

Referência: jogos de palavras no Brasil cobram de R$ 7,90 a 14,90 para tirar anúncios e de R$ 9,90 a 19,90 por mês de VIP. Os preços acima ficam na faixa de baixo, porque o público ainda é pequeno.

## Como fazer

### Fase 1: nativo e servidor (precisa de AAB 6.8 e revisão da Play)

1. **`BillingPlugin.java`:**
   - Aceitar `SUBS` além de `INAPP` (detalhes do produto com base plans e ofertas, e o `offerToken` na compra).
   - Para compras que não se consomem (Sem anúncios e Plus), usar `acknowledge` em vez de `consume`.
   - `queryPurchases` das duas listas para restaurar na abertura do app.
   - Abrir "Gerenciar assinatura" na Play.
2. **Function `iap.js`:**
   - `verifyEntitlement` usa `purchases.subscriptionsv2.get` para o Plus e `purchases.products.get` para Sem anúncios.
   - Grava `entitlements/{uid}` = `{ noAds, plus: { until, state, autoRenew } }`. As regras do RTDB deixam o app só ler.
3. **Renovação, cancelamento e reembolso:**
   - Conferir de novo ao abrir o app quando `until` já passou.
   - Depois (fase 3): notificações em tempo real da Play (RTDN via Pub/Sub) para cortar na hora.
4. **Botão "Restaurar compras"** na loja.
5. **Proteção para quem não atualizou:** a tela do Plus só aparece em quem tem o nativo novo (`Billing.capabilities().subs`). Quem está em 6.7 ou anterior continua como hoje.

### Fase 2: telas e regras (atualização ao vivo, depois da fase 1 na loja)

- **Loja:**
  - Cartão grande do Plus no topo da aba Itens, com a página de benefícios.
  - Cartão "Sem anúncios" logo abaixo.
- **Momentos de oferta**, no máximo 1 por dia e nunca no tutorial:
  - Ao fechar um vídeo de tela cheia: "Jogue sem interrupções – Plus 3 dias grátis".
  - Ao ficar sem moedas para uma dica ou item.
- **Regras:**
  - `adBreak`: não mostra vídeo se `noAds` ou Plus ativo.
  - Vídeo premiado: com o Plus vira "Pegar 50 moedas", sem vídeo, ainda limitado a 5 por dia.
  - Moedas: multiplicador do Plus na vitória, na recompensa diária e na 1ª dica grátis.
- **Texto obrigatório da Play na tela de compra:**
  - Preço por período e quando renova.
  - Como cancelar.
  - Fim do teste grátis.
- **Política de privacidade e termos no site:** acrescentar a assinatura.

### Fase 3: medir e ajustar (1–2 semanas)

- **Eventos:**
  - `plus_paywall_shown` (com `source`), `plus_purchase_start`, `plus_purchased` (com `plan`) e `plus_cancel`.
  - `noads_purchased`.
  - `entitlement_restored`.
- **Comparar:**
  - Receita por usuário ativo por dia (anúncios + compras) antes e depois.
  - Retenção D1 e D7 de quem viu a oferta.
  - Quantos começam o teste e quantos pagam depois.
- **Na Play Console:** ver os relatórios de assinaturas (ativas, cancelamentos, receita).

## Expectativa honesta

- **Conversão típica:**
  - Em jogos casuais, 0,5–2% dos ativos por dia compram "Sem anúncios" ou assinam.
  - Com ~170 ativos por dia, isso é **1 a 3 compras por semana** no começo.
- **Por que vale mesmo assim:**
  - Um único assinante mensal (~R$ 7) rende mais que vários dias de AdMob hoje.
  - Quando a base crescer com as campanhas, a receita cresce junto.
- **O que pode dar errado:**
  - Benefícios de moedas fortes demais desvalorizam os pacotes.
  - Por isso o Plus dá **+50%**, não o dobro, e mantém o teto diário.

## Decisões do dono

1. **Ordem:**
   - Fazer os dois juntos (Sem anúncios + Plus)?
   - Ou começar só pelo "Sem anúncios", que é mais simples, e o Plus depois?
2. **Preços:** os da tabela ou outros?
3. **Benefícios do Plus:** algum a tirar ou pôr? Principalmente "pegar moedas do vídeo sem ver o vídeo" e o "+50%".
4. **Missões diárias:** entram junto (só atualização ao vivo) ou depois?
5. **Teste grátis:** 3 dias, 7 dias ou nenhum?
