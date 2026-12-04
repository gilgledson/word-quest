/**
 * Pacotes de moedas pagos: o bottom sheet com os pacotes (preço da Google Play, na moeda do jogador)
 * e os lugares que o abrem: o botão "Comprar moedas" da loja, o "+" das moedas no topo e o banner
 * da oferta de início na tela inicial. Só aparece no app Android com os produtos ativos na Play
 * Console; no navegador, ou antes de os produtos existirem, tudo fica como antes.
 */
import { useEffect, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence } from "motion/react";
import { Plus, X } from "lucide-react";
import { create } from "zustand";
import { BottomSheet } from "../components/BottomSheet";
import { CoinIcon } from "../components/CoinIcon";
import {
  COIN_PACKS,
  packOf,
  type CoinPack,
  type PackId,
} from "../game/coinPacks";
import { today } from "../data/catalog";
import { coinPacksT as t } from "../i18n/screens";
import {
  buyPack,
  loadPacks,
  resumePurchases,
  useBilling,
} from "../services/billing";
import { playSfx } from "../services/sound";
import { track } from "../services/telemetry";
import { usePlayer } from "../stores/player";
import { useBannerFits } from "./HomeCards";

/** De onde o sheet foi aberto (vai para a medição). */
export type PacksSource = "loja" | "topo" | "home";

interface PacksUi {
  open: boolean;
  source: PacksSource;
  /** Pacote sendo comprado (tela da Play aberta ou conferência no servidor). */
  busy?: PackId;
  /** Resultado da última compra, mostrado no lugar da lista até fechar. */
  result?: { msg: string; good: boolean };
}
export const usePacksUi = create<PacksUi>(() => ({
  open: false,
  source: "loja",
}));

/** Abre o sheet dos pacotes. */
export function openCoinPacks(source: PacksSource) {
  usePacksUi.setState({ open: true, source, result: undefined });
  track("coins_packs_open", {
    source,
    coins: usePlayer.getState().player.coins,
  });
}
const closeCoinPacks = () =>
  usePacksUi.setState({ open: false, result: undefined });

/** Compra um pacote; o sheet abre (se ainda não estava) e mostra o resultado. */
export async function buyFromPacks(id: PackId, source: PacksSource) {
  if (usePacksUi.getState().busy) return;
  usePacksUi.setState({ open: true, source, busy: id, result: undefined });
  const r = await buyPack(id);
  let result: PacksUi["result"];
  if (r.ok) {
    result = { msg: r.coins ? t.done(r.coins) : t.already, good: true };
    if (r.coins) playSfx(usePlayer.getState().player.sound, "buy");
  } else if (r.reason === "unverified")
    result = { msg: t.unverified, good: false };
  else if (r.reason === "failed") result = { msg: t.failed, good: false };
  usePacksUi.setState({ busy: undefined, result });
}

/** Pacotes à venda para este jogador, com o preço da Play (vazio: nada de pacotes nesta versão). */
export function usePacks(): CoinPack[] {
  const products = useBilling((s) => s.products);
  const starter = usePlayer((s) => s.player.starterBought);
  useEffect(() => void loadPacks(), []);
  return useMemo(
    () => COIN_PACKS.filter((p) => products[p.id] && !(p.once && starter)),
    [products, starter],
  );
}

const TAGS: Record<NonNullable<CoinPack["tag"]>, () => string> = {
  oferta: () => t.tagOffer,
  popular: () => t.tagPopular,
  valor: () => t.tagValue,
};

/** Botão "Comprar moedas" no topo da loja. */
export function CoinPacksButton() {
  const packs = usePacks();
  if (!packs.length) return null;
  return (
    <button
      type="button"
      className="coin-packs-open"
      onClick={() => openCoinPacks("loja")}
    >
      <CoinIcon size={18} />
      {t.open}
      <Plus size={16} aria-hidden="true" />
    </button>
  );
}

/** O sheet dos pacotes (uma vez no app, no Layout). */
export function CoinPacksHost() {
  const { open, source, busy, result } = usePacksUi();
  const products = useBilling((s) => s.products);
  const packs = usePacks();
  const inShop = useLocation().pathname === "/loja";
  return (
    <AnimatePresence>
      {open && (
        <BottomSheet
          title={t.title}
          className="coin-packs-sheet"
          onClose={closeCoinPacks}
        >
          {result ? (
            <div
              className={`coin-packs-result ${result.good ? "good" : "bad"}`}
              role="status"
            >
              {result.good && (
                <img
                  src="/art/loja/moedas.webp"
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                />
              )}
              <p>{result.msg}</p>
              <button
                type="button"
                className="button primary"
                onClick={closeCoinPacks}
              >
                {t.ok}
              </button>
            </div>
          ) : (
            <>
              <ul className="coin-packs">
                {packs.map((pack) => (
                  <li
                    key={pack.id}
                    className={`coin-pack coin-pack-${pack.tag ?? "plain"}`}
                  >
                    {pack.tag && (
                      <span className="coin-pack-tag">{TAGS[pack.tag]()}</span>
                    )}
                    <img
                      className={`coin-pack-art size-${COIN_PACKS.indexOf(pack)}`}
                      src="/art/loja/moedas.webp"
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                    />
                    <div className="coin-pack-text">
                      <strong>{t.coins(pack.coins)}</strong>
                      {pack.once && <small>{t.tagOfferNote}</small>}
                    </div>
                    <button
                      type="button"
                      className="button primary coin-pack-buy"
                      disabled={!!busy}
                      aria-busy={busy === pack.id}
                      aria-label={t.buyLabel(pack.coins, products[pack.id])}
                      onClick={() => void buyFromPacks(pack.id, source)}
                    >
                      {busy === pack.id ? "…" : products[pack.id]}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="coin-packs-note">{t.paidBy}</p>
              {/* Aberto pelo topo ou pela tela inicial: atalho para a loja (o "+" levava para lá). */}
              {!inShop && (
                <Link
                  className="coin-packs-shop"
                  to="/loja"
                  onClick={closeCoinPacks}
                >
                  {t.toShop}
                </Link>
              )}
            </>
          )}
        </BottomSheet>
      )}
    </AnimatePresence>
  );
}

/**
 * Banner "Oferta de início" da tela inicial, no lugar do banner do vídeo quando não há vídeo. Só a
 * partir do segundo dia de jogo, para quem ainda não comprou, e some no dia em que é dispensado.
 * Só aparece onde cabe sem rolar a tela.
 */
export function StarterOfferBanner() {
  const packs = usePacks();
  const products = useBilling((s) => s.products);
  const firstDay = usePlayer((s) => s.player.firstDay);
  const hidden = usePlayer((s) => s.player.offerHidden);
  const busy = usePacksUi((s) => s.busy);
  const day = today();
  const show =
    packs.some((p) => p.id === "oferta_inicio") &&
    !!firstDay &&
    firstDay < day &&
    hidden !== day;
  const { ref, fits } = useBannerFits(show);
  useEffect(() => {
    if (show && fits) track("starter_offer_shown");
  }, [show, fits]);
  if (!show) return null;
  const pack = packOf("oferta_inicio")!;
  return (
    <section
      ref={ref}
      className={`home-video-card home-offer-card${fits ? "" : " measuring"}`}
      aria-label={t.tagOffer}
      aria-hidden={fits ? undefined : true}
    >
      <img
        className="home-video-art"
        src="/art/loja/moedas.webp"
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <span className="home-card-text">
        <strong>{t.coins(pack.coins)}</strong>
        <small>{t.tagOffer}</small>
      </span>
      <button
        type="button"
        className="home-offer-buy"
        disabled={!!busy || !fits}
        aria-label={t.buyLabel(pack.coins, products[pack.id])}
        onClick={() => void buyFromPacks(pack.id, "home")}
      >
        {busy === pack.id ? "…" : products[pack.id]}
      </button>
      <button
        type="button"
        className="home-offer-close"
        aria-label={t.offerHide}
        disabled={!fits}
        onClick={() => {
          usePlayer.getState().update((p) => ({ ...p, offerHidden: day }));
          track("starter_offer_hidden");
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </section>
  );
}

/**
 * Na abertura do app: entrega compras pagas que ficaram para trás e anota o primeiro dia de jogo
 * (a oferta de início só aparece a partir do dia seguinte). Não desenha nada.
 */
export function PurchaseResume() {
  const ready = usePlayer((s) => s.ready);
  useEffect(() => {
    if (!ready) return;
    const { player, update } = usePlayer.getState();
    if (!player.firstDay) update((p) => ({ ...p, firstDay: today() }));
    void resumePurchases();
  }, [ready]);
  return null;
}
