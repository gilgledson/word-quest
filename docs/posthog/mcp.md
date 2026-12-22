# MCP do PostHog para agentes (só leitura)

O MCP fica **no ambiente do agente** (Claude Code na máquina do dono), nunca no jogo nem no repositório.
Ainda não foi ligado: o projeto não existe.

## Servidor

- Endereço oficial: `https://mcp.posthog.com/mcp` (região escolhida no login; usar **EU**).
- Autenticação: OAuth no navegador (recomendado) ou uma Personal API key com escopos só de leitura.
- Modo só leitura: o servidor oferece as ferramentas de consulta (insights, HogQL, eventos, erros,
  flags, experimentos) e esconde as de criar e alterar.

## Como ligar (o dono, uma vez)

```bash
claude mcp add --transport http posthog https://mcp.posthog.com/mcp
```

Depois, `/mcp` no Claude Code para fazer o login (o PostHog também tem um assistente de instalação do
MCP; conferir o comando atual na documentação "MCP server" antes de usar).

Se usar chave em vez de OAuth: criar em _Settings → Personal API keys_, só escopos de **leitura**
(os `…:read` de consultas, insights, erros, flags, experimentos e pesquisas), limitada ao projeto do WordQuest. Guardar na configuração do Claude Code do usuário
(`~/.claude.json`), **nunca** em arquivo do repositório. `.env.example` não tem campo para ela de propósito.

## Regras para os agentes

- Só leitura. Criar painel, flag, experimento ou pesquisa precisa de pedido explícito do dono, e cada
  mudança em produção também.
- Nada de exportar listas de pessoas ou dados por jogador para fora do PostHog.
- Perguntas típicas: "funil da primeira experiência dos últimos 7 dias por plataforma", "erros novos
  desde o pacote 7.18.20261222-1451", "D1 da coorte de 20/12 no Android".
