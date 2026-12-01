// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/types.ts. Não edite.
/**
 * Construtor de Palavras: tipos do motor. Tudo aqui é dado puro (JSON), sem React nem Firebase,
 * para o mesmo motor rodar no aparelho (partida offline e bot) e na Cloud Function (duelo online).
 * Plano: docs/planos/construtor-palavras.md.
 */

/** Casa especial: 2L/3L multiplicam a letra; 2P/3P multiplicam a palavra inteira. */

/**
 * Quando a partida acaba pelo saco de letras:
 * - `bag_empty`: assim que o saco esvazia;
 * - `bag_empty_and_rack_empty` (padrão): saco vazio e alguém sem peças na mão;
 * - `bag_empty_final_round`: saco vazio, e cada jogador ainda tem mais uma vez.
 */

/** Uma sequência contínua de 2+ letras afetada por uma jogada. */

/**
 * Motivo do fim: `bag` (saco e mão vazios / regra do saco), `scoreless` (turnos seguidos sem
 * pontuar), `board_full`, `board_blocked` (nenhuma casa de conexão aceita letra), `no_moves` (saco
 * vazio e ninguém tem jogada), `resign` e `timeout` (abandono pelo prazo).
 */

/** Resumo do fim (histórico e balanceamento). */

/** O que todo mundo pode ver: sem a ordem do saco, sem as mãos, sem a semente. */

/** Validador de palavras (o dicionário de uma versão e idioma). */

