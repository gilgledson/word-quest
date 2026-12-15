/**
 * Medição da economia de moedas (o saldo fica só no aparelho): cada mudança de moedas vira o evento
 * `coins_flow` (origem, se ganhou ou gastou, quanto e o saldo depois) e a faixa do saldo fica na
 * propriedade do usuário `coins_bucket`. Uma vez por abertura do app sai `coins_snapshot` com o
 * saldo, para ver a distribuição dos saldos.
 *
 * Quem muda as moedas diz a origem antes, com `coinSource("loja")`; sem origem, vale "outro".
 */
import { setUserProperty, track } from "./telemetry";

/** Origens das moedas (nomes curtos: viram valor de dimensão no Firebase). */
export type CoinSource =
  | "partida"
  | "online"
  | "aposta"
  | "diario_login"
  | "sequencia"
  | "video"
  | "bau"
  | "conquista"
  | "liga"
  | "ranking_diario"
  | "convite"
  | "loja_item"
  | "loja_avatar"
  | "loja_moldura"
  | "loja_tabuleiro"
  | "bau_sorte"
  | "dica"
  | "dobro_xp"
  | "presente"
  | "presente_enviado"
  | "nuvem"
  | "compra"
  | "tema_ia"
  | "plus_video"
  | "sem_anuncios"
  | "livro"
  | "atualizacao";

let pending: CoinSource | undefined;
/** Marca a origem da próxima mudança de moedas. */
export function coinSource(source: CoinSource) {
  pending = source;
}

/** Faixa do saldo (para a propriedade do usuário e o retrato do saldo). */
export function coinBucket(coins: number): string {
  if (coins < 100) return "0-99";
  if (coins < 300) return "100-299";
  if (coins < 600) return "300-599";
  if (coins < 1000) return "600-999";
  if (coins < 2000) return "1000-1999";
  return "2000+";
}

interface CoinStore {
  getState(): { player: { coins: number }; ready: boolean };
  subscribe(
    fn: (
      s: { player: { coins: number }; ready: boolean },
      prev: { player: { coins: number }; ready: boolean },
    ) => void,
  ): () => void;
}

/**
 * Acompanha as moedas do jogador. A carga do progresso salvo (quando `ready` vira true) não conta
 * como ganho: só as mudanças depois disso.
 */
export function watchCoins(store: CoinStore) {
  let snapshot = false;
  const ready = (coins: number) => {
    setUserProperty("coins_bucket", coinBucket(coins));
    if (snapshot) return;
    snapshot = true;
    track("coins_snapshot", { coins, bucket: coinBucket(coins) });
  };
  if (store.getState().ready) ready(store.getState().player.coins);
  return store.subscribe((s, prev) => {
    if (!s.ready) return;
    if (!prev.ready) {
      pending = undefined;
      ready(s.player.coins);
      return;
    }
    const delta = s.player.coins - prev.player.coins;
    if (!delta) return;
    const source = pending ?? "outro";
    pending = undefined;
    track("coins_flow", {
      source,
      kind: delta > 0 ? "earn" : "spend",
      amount: Math.abs(delta),
      balance: s.player.coins,
    });
    if (coinBucket(s.player.coins) !== coinBucket(prev.player.coins))
      setUserProperty("coins_bucket", coinBucket(s.player.coins));
  });
}
