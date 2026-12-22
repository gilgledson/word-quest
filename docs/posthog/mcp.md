# MCP do PostHog para agentes (só leitura)

O MCP fica **no ambiente do agente** (Claude Code na máquina do dono), nunca no jogo. Nada foi ligado:
o projeto ainda não existe. Conferido na documentação oficial do PostHog em 22/12/2026 ("Model Context
Protocol", página do Claude Code e FAQ).

## O que a documentação garante

- Servidor: `https://mcp.posthog.com/mcp`. A região (US/EU) é escolhida pela conta no login, sem endereço
  separado para a EU. Links do app EU: `https://eu.posthog.com`.
- **Só leitura**: `?readonly=true` na URL ou o cabeçalho `x-posthog-read-only: true` (o cabeçalho vale
  mais). Tira todas as ferramentas que criam, alteram ou apagam.
- **Recursos**: `?features=` com a lista do que o agente pode ver. Para o WordQuest:
  `product_analytics,insights,sql,events,error_tracking,dashboards,flags,experiments,surveys,docs`. Ficam de
  fora `persons` (dados por pessoa), `replay`, `workflows`, `hog_functions`, `data_warehouse`.
- **Projeto**: `?project_id=` só escolhe o projeto inicial; **não limita o acesso**. Para limitar, na tela
  de consentimento do OAuth escolha _Projects → WordQuest_, ou use uma chave pessoal limitada ao projeto.
- **Login**: OAuth no navegador (o recomendado). Alternativa: chave pessoal com o preset "MCP Server",
  enviada em `Authorization: Bearer phx_…`.

## Como ligar (o dono, uma vez, depois de criar o projeto)

Troque `ID_DO_PROJETO` pelo número do projeto e rode:

```bash
claude mcp add --transport http posthog "https://mcp.posthog.com/mcp?readonly=true&features=product_analytics,insights,sql,events,error_tracking,dashboards,flags,experiments,surveys,docs&project_id=ID_DO_PROJETO" --header "x-posthog-read-only: true" -s user
```

Depois, `/mcp` no Claude Code → `posthog` → login (escolher só o projeto do WordQuest). O mesmo em formato
de arquivo está em [mcp.example.json](mcp.example.json). Ele **não** fica como `.mcp.json` na raiz de
propósito: cada sessão do repositório pediria para ligar.

Com chave em vez de OAuth: acrescente `--header "Authorization: Bearer phx_…"`. A chave fica na
configuração do Claude Code do usuário (`-s user`, em `~/.claude.json`), **nunca** em arquivo do
repositório nem no `.env`.

## Consultas prontas sem MCP

`node scripts/posthog-paineis.mjs --rodar` roda as consultas dos painéis ([paineis.json](paineis.json)) no
endpoint documentado `/api/projects/:id/query/`, só leitura. Ambiente: `POSTHOG_PERSONAL_API_KEY` (escopo
`query:read`), `POSTHOG_PROJECT_ID`, e `POSTHOG_APP_HOST` (padrão `https://eu.posthog.com`).

## Regras para os agentes

- Só leitura. Criar painel, flag, experimento ou pesquisa: pedido explícito do dono, e então uma conexão à
  parte sem `readonly`, só para aquilo.
- Nada de exportar dados por jogador para fora do PostHog.
- Perguntas típicas: "funil do tutorial dos últimos 7 dias por plataforma", "erros novos desde o pacote
  7.18.20261222-1451", "D1 da coorte de 20/12 no Android".
