/**
 * Pacotes de moedas pagos: o bottom sheet com os pacotes (preço da Google Play, na moeda do jogador)
 * e os lugares que o abrem: o botão "Comprar moedas" da loja, o "+" das moedas no topo e o banner
 * da oferta de início na tela inicial. Só aparece no app Android com os produtos ativos na Play
 * Console; no navegador, ou antes de os produtos existirem, tudo fica como antes.
 */
import { useEffect, useMemo, useState } from "react";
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
import {
  OFFER_MS,
  countdown,
  startOffer,
  starterDeal,
} from "../game/starterOffer";
import { today } from "../data/catalog";
import { coinPacksT as t } from "../i18n/screens";
import {
  buyPack,
  listenPurchases,
  loadPacks,
  resumePurchases,
  useBilling,
} from "../services/billing";
import { isIos } from "../services/ios";
import { restorePremium } from "../services/premium";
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
  const until = usePlayer((s) => s.player.offerUntil);
  const [, rerender] = useState(0);
  useEffect(() => void loadPacks(), []);
  // No fim do prazo a oferta sai da lista (mesmo com a tela aberta).
  useEffect(() => {
    if (until === undefined || Date.now() >= until) return;
    const id = setTimeout(
      () => rerender((n) => n + 1),
      Math.min(until - Date.now() + 50, 2 ** 31 - 1),
    );
    return () => clearTimeout(id);
  }, [until]);
  const expired = until !== undefined && Date.now() >= until;
  return useMemo(
    () =>
      COIN_PACKS.filter(
        (p) => products[p.id] && !(p.once && (starter || expired)),
      ),
    [products, starter, expired],
  );
}

/** Quanto falta para a oferta de início acabar (atualiza a cada segundo; sem prazo, `undefined`). */
function useOfferLeft(): number | undefined {
  const until = usePlayer((s) => s.player.offerUntil);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === undefined) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  return until === undefined
    ? undefined
    : Math.min(OFFER_MS, Math.max(0, until - now));
}

/** Começa o prazo da oferta de início (na primeira vez que ela aparece). */
const markOfferSeen = () => {
  const { player, update } = usePlayer.getState();
  if (player.offerUntil === undefined && !player.starterBought) {
    update((p) => startOffer(p));
    track("starter_offer_started");
  }
};

/** O preço normal (riscado) e o desconto da oferta, no formato da Play. */
function useStarterDeal() {
  const products = useBilling((s) => s.products);
  const offer = packOf("oferta_inicio")!;
  const base = packOf("moedas_400")!;
  return starterDeal(
    products[offer.id],
    offer.coins,
    products[base.id],
    base.coins,
  );
}

/** Botão de compra da oferta: o preço normal riscado em cima do preço da oferta. */
function OfferPrice({ price, regular }: { price: string; regular?: string }) {
  return (
    <span className="offer-price">
      {regular && (
        <s className="offer-regular" aria-label={t.regular(regular)}>
          {regular}
        </s>
      )}
      <span>{price}</span>
    </span>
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
  const deal = useStarterDeal();
  const left = useOfferLeft();
  const offerListed =
    open && !result && packs.some((p) => p.id === "oferta_inicio");
  useEffect(() => {
    if (offerListed) markOfferSeen();
  }, [offerListed]);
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
                      <span className="coin-pack-tag">
                        {TAGS[pack.tag]()}
                        {pack.once && deal && (
                          <b className="offer-off">{t.off(deal.off)}</b>
                        )}
                      </span>
                    )}
                    <img
                      className={`coin-pack-art size-${COIN_PACKS.indexOf(pack)}`}
                      src="/art/loja/moedas.webp"
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                    />
                    <div className="coin-pack-text">
                      <strong>
                        <PackCoins label={t.coins(pack.coins)} />
                      </strong>
                      {pack.once &&
                        (left !== undefined ? (
                          <OfferTimer left={left} />
                        ) : (
                          <small>{t.tagOfferNote}</small>
                        ))}
                    </div>
                    <button
                      type="button"
                      className="button primary coin-pack-buy"
                      disabled={!!busy}
                      aria-busy={busy === pack.id}
                      aria-label={t.buyLabel(pack.coins, products[pack.id])}
                      onClick={() => void buyFromPacks(pack.id, source)}
                    >
                      {busy === pack.id ? (
                        "…"
                      ) : pack.once ? (
                        <OfferPrice
                          price={products[pack.id]}
                          regular={deal?.regular}
                        />
                      ) : (
                        products[pack.id]
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="coin-packs-note">
                {isIos() ? t.paidByIos : t.paidBy}
              </p>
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

/** Tempo que a oferta ainda vale: relógio + "47:59:59" (o leitor de tela ouve "Termina em …"). */
function OfferTimer({ left }: { left: number }) {
  const time = countdown(left);
  return (
    <small className="offer-timer" aria-label={t.endsIn(time)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="13" r="8" />
        <path d="M12 9v4l2.5 2.5M9.5 3h5" />
      </svg>
      {time}
    </small>
  );
}

/**
 * "1.000 moedas" em duas linhas: o número grande em cima e a palavra menor embaixo. Assim todas as
 * linhas da lista ficam iguais e o nome não passa por baixo do botão quando o preço é longo.
 */
function PackCoins({ label }: { label: string }) {
  const cut = label.indexOf(" ");
  if (cut < 0) return <>{label}</>;
  return (
    <>
      <span className="coin-pack-n">{label.slice(0, cut)}</span>{" "}
      <span className="coin-pack-unit">{label.slice(cut + 1)}</span>
    </>
  );
}

/**
 * A oferta de início pode aparecer na tela inicial: está à venda (e no prazo), o jogador já está
 * no 2º dia ou depois, e não a fechou hoje. Quando sim, ela fica no lugar do banner do vídeo.
 */
export function useStarterOfferUp(): boolean {
  const packs = usePacks();
  const firstDay = usePlayer((s) => s.player.firstDay);
  const hidden = usePlayer((s) => s.player.offerHidden);
  const day = today();
  return (
    packs.some((p) => p.id === "oferta_inicio") &&
    !!firstDay &&
    firstDay < day &&
    hidden !== day
  );
}

/**
 * Banner "Oferta de início" da tela inicial, no lugar do banner do vídeo quando não há vídeo. Só a
 * partir do segundo dia de jogo, para quem ainda não comprou, e some no dia em que é dispensado.
 * Só aparece onde cabe sem rolar a tela. Como promoção: desconto, preço normal riscado e o tempo
 * que falta (o prazo começa na primeira vez que a oferta aparece; game/starterOffer).
 */
export function StarterOfferBanner() {
  const products = useBilling((s) => s.products);
  const busy = usePacksUi((s) => s.busy);
  const deal = useStarterDeal();
  const left = useOfferLeft();
  const show = useStarterOfferUp();
  const { ref, fits } = useBannerFits(show);
  useEffect(() => {
    if (!show || !fits) return;
    markOfferSeen();
    track("starter_offer_shown", deal ? { off: deal.off } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez por exibição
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
        <strong>
          {t.coins(pack.coins)}
          {deal && <b className="offer-off">{t.off(deal.off)}</b>}
        </strong>
        {left !== undefined ? (
          <OfferTimer left={left} />
        ) : (
          <small>{t.tagOffer}</small>
        )}
      </span>
      <button
        type="button"
        className="home-offer-buy"
        disabled={!!busy || !fits}
        aria-label={t.buyLabel(pack.coins, products[pack.id])}
        onClick={() => void buyFromPacks(pack.id, "home")}
      >
        {busy === pack.id ? (
          "…"
        ) : (
          <OfferPrice price={products[pack.id]} regular={deal?.regular} />
        )}
      </button>
      <button
        type="button"
        className="home-offer-close"
        aria-label={t.offerHide}
        disabled={!fits}
        onClick={() => {
          usePlayer.getState().update((p) => ({ ...p, offerHidden: today() }));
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
    listenPurchases(() => void restorePremium(true, false));
  }, [ready]);
  return null;
}
