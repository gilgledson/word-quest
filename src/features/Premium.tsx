/**
 * Telas do WordQuest Plus e do "Sem anúncios" (plano: docs/planos/assinatura-sem-anuncios.md):
 * - `PremiumHost`: o bottom sheet com os benefícios, os planos (anual e mensal, com o teste grátis
 *   quando o jogador tem direito), o "Sem anúncios" e "Restaurar compras";
 * - `PremiumShopCard`: o cartão no topo da aba Itens da loja;
 * - `PremiumResume`: na abertura do app, busca os preços e confere as compras da conta Google.
 * Só aparece no app Android com o código nativo novo e os produtos ativos na Play Console.
 */
import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { BottomSheet } from "../components/BottomSheet";
import { today } from "../data/catalog";
import { rewardOf } from "../game/loginReward";
import { REWARDED } from "../game/rewarded";
import {
  isPlus,
  parsePeriod,
  plusOpenDue,
  PREMIUM,
  yearlySaving,
  type PlusPlan,
} from "../game/premium";
import { premiumT as t } from "../i18n/screens";
import { artLang, locale } from "../i18n";
import {
  buyPremium,
  closePremium,
  loadPremium,
  managePlus,
  openPremium,
  premiumOnSale,
  restorePremium,
  usePremium,
  type PlanOffer,
} from "../services/premium";
import { SITE_URL } from "../game/dailyShare";
import { interstitialEnabled } from "../services/adsConfig";
import { APPLE_TERMS_URL, hasVideos, isIos } from "../services/ios";
import { playDays } from "../services/review";
import { playSfx } from "../services/sound";
import { usePlayer } from "../stores/player";

/** "3 dias", "1 semana" a partir do período da Play ("P3D"). */
function periodText(iso: string | undefined) {
  const p = parsePeriod(iso);
  if (!p) return undefined;
  if (p.unit === "D") return t.days(p.n);
  if (p.unit === "W") return t.days(p.n * 7);
  return `${p.n} ${t.unit[p.unit]}`;
}
const unitOf = (offer: PlanOffer) =>
  t.unit[parsePeriod(offer.period)?.unit ?? "M"];

/** Artes do Plus (geradas no ChatGPT: docs/referencias/plus-icones-chatgpt.png). */
const ART = "/art/plus";
/** Ícone de cada benefício, na ordem de `premiumT.benefits`. */
const BENEFIT_ICONS = [
  "sem-anuncios",
  "video-moedas",
  "mais-moedas",
  "presente",
  "lampada",
];
const Art = ({ name, className }: { name: string; className: string }) => (
  <img
    className={className}
    src={`${ART}/${name}.webp`}
    alt=""
    aria-hidden="true"
    draggable={false}
  />
);

const dateText = (ms: number) =>
  new Date(ms).toLocaleDateString(locale(), {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** Cartão do Plus no topo da aba Itens da loja. */
export function PremiumShopCard() {
  const onSale = usePremium(premiumOnSale);
  const plans = usePremium((s) => s.plans);
  const plus = usePlayer((s) => isPlus(s.player));
  useEffect(() => void loadPremium(), []);
  if (!onSale) return null;
  const trial = Object.values(plans).find((p) => p?.trial)?.trialPeriod;
  const days = parsePeriod(trial);
  return (
    <button
      type="button"
      className={`plus-card${plus ? " active" : ""}`}
      aria-label={`${t.shopTitle}: ${isIos() ? t.shopSubIos : t.shopSub}`}
      onClick={() => openPremium("loja")}
    >
      <span className="plus-tag">
        <Art name="coroa" className="plus-tag-icon" />
        {t.newTag}
      </span>
      {/* Banner inteiro desenhado no ChatGPT, com o texto já na arte (um por idioma). */}
      {/* iPhone: a do topo da tela, porque a do banner fala em "sem anúncios". */}
      <Art
        name={`${isIos() ? "topo" : "banner"}-${artLang()}`}
        className="plus-card-banner"
      />
      <span className="plus-card-cta">
        {plus
          ? t.shopActive
          : days?.unit === "D"
            ? t.shopTrial(days.n)
            : t.shopOpen}
      </span>
    </button>
  );
}

/** O sheet do Plus (uma vez no app, no Layout). */
export function PremiumHost() {
  const { open, busy, result, plans, noAdsPrice } = usePremium();
  const player = usePlayer((s) => s.player);
  const plus = isPlus(player);
  const noAds = !!player.premium?.noAds;
  const [plan, setPlan] = useState<PlusPlan>("anual");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!open) setNote("");
  }, [open]);
  useEffect(() => {
    if (open && !plans[plan] && plans.mensal) setPlan("mensal");
  }, [open, plans, plan]);
  useEffect(() => {
    if (result?.kind === "plus" || result?.kind === "noads")
      playSfx(usePlayer.getState().player.sound, "win");
  }, [result]);
  const offer = plans[plan];
  const saving = yearlySaving(plans.mensal?.micros, plans.anual?.micros);
  const trial = offer?.trial ? periodText(offer.trialPeriod) : undefined;
  /** Teste grátis de algum plano (o destaque no topo não depende do plano marcado). */
  const trialOffer = Object.values(plans).find((o) => o?.trial);
  const trialAny = trialOffer ? periodText(trialOffer.trialPeriod) : undefined;
  const until = player.premium?.plusUntil;
  return (
    <AnimatePresence>
      {open && (
        <BottomSheet
          title={t.title}
          className="plus-sheet"
          onClose={closePremium}
        >
          {result ? (
            <div
              className={`coin-packs-result ${result.kind === "failed" || result.kind === "unverified" ? "bad" : "good"}`}
              role="status"
            >
              {(result.kind === "plus" || result.kind === "noads") && (
                <Art name="plus-coroa" className="plus-done-art" />
              )}
              <p>
                {result.kind === "plus"
                  ? t.donePlus
                  : result.kind === "noads"
                    ? t.doneNoAds(PREMIUM.noAdsBonus)
                    : result.kind === "unverified"
                      ? t.unverified
                      : t.failed}
              </p>
              <button
                type="button"
                className="button primary"
                onClick={closePremium}
              >
                {t.ok}
              </button>
            </div>
          ) : (
            <>
              <div className="plus-hero">
                {/* Topo inteiro desenhado no ChatGPT, com o texto já na arte (um por idioma). */}
                <Art name={`topo-${artLang()}`} className="plus-hero-art" />
              </div>
              <ul className="plus-benefits">
                {t.benefits.map((b, i) =>
                  // Sem o vídeo de tela cheia no app, "Sem vídeos entre as partidas" não é benefício.
                  i === 0 && !interstitialEnabled() ? null : (
                    <li key={b}>
                      <Art
                        name={
                          i === 1 && !hasVideos() ? "moedas" : BENEFIT_ICONS[i]
                        }
                        className="plus-benefit-art"
                      />
                      {i === 1 && !hasVideos()
                        ? t.benefitGift(REWARDED.coins * REWARDED.maxPerDay)
                        : b}
                    </li>
                  ),
                )}
              </ul>
              {plus && until ? (
                <div className="plus-active">
                  <Art name="coroa" className="plus-active-art" />
                  <div className="plus-active-info">
                    <span className="plus-active-badge">✓ {t.activeBadge}</span>
                    <strong>{t.shopActive}</strong>
                    <span>
                      {player.premium?.plusPlan === "anual"
                        ? t.yearly
                        : t.monthly}
                      {" · "}
                      {player.premium?.plusRenews
                        ? t.renews(dateText(until))
                        : t.activeUntil(dateText(until))}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="button plus-manage"
                    onClick={managePlus}
                  >
                    {t.manage}
                  </button>
                </div>
              ) : (
                <>
                  {/* iPhone: a Apple exige o preço com mais destaque que o teste grátis (regra 3.1.2). */}
                  {trialAny && !isIos() && (
                    <div className="plus-trial-hero" role="note">
                      <Art name="presente" className="plus-trial-art" />
                      <span>
                        <strong>{t.trialHero(trialAny)}</strong>
                        <small>{t.trialHeroSub}</small>
                      </span>
                    </div>
                  )}
                  <div
                    className="plus-plans"
                    role="radiogroup"
                    aria-label={t.title}
                  >
                    {(["anual", "mensal"] as const).map((id) => {
                      const o = plans[id];
                      if (!o) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={plan === id}
                          className={`plus-plan${plan === id ? " on" : ""}`}
                          onClick={() => setPlan(id)}
                        >
                          {id === "anual" && (
                            <span className="plus-tag plus-plan-tag">
                              <Art name="coroa" className="plus-tag-icon" />
                              {t.popular}
                            </span>
                          )}
                          {id === "anual" && saving && (
                            <span className="plus-plan-save">
                              {t.save(saving)}
                            </span>
                          )}
                          <strong>
                            {id === "anual" ? t.yearly : t.monthly}
                          </strong>
                          {/* Com teste grátis, o grátis vem primeiro e o preço depois, menor. */}
                          {isIos() ? (
                            <>
                              <span className="plus-plan-price plus-plan-main">
                                {t.perPeriod(o.price, unitOf(o))}
                              </span>
                              {o.trial && periodText(o.trialPeriod) && (
                                <small>
                                  {t.trialPlan(periodText(o.trialPeriod)!)}
                                </small>
                              )}
                            </>
                          ) : o.trial && periodText(o.trialPeriod) ? (
                            <>
                              <span className="plus-plan-price plus-plan-free">
                                {t.trialPlan(periodText(o.trialPeriod)!)}
                              </span>
                              <small>
                                {t.thenPrice(t.perPeriod(o.price, unitOf(o)))}
                              </small>
                            </>
                          ) : (
                            <span className="plus-plan-price">
                              {t.perPeriod(o.price, unitOf(o))}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {offer && (
                    <>
                      <button
                        type="button"
                        className="button primary plus-buy"
                        disabled={!!busy}
                        aria-busy={busy === plan}
                        onClick={() => void buyPremium(plan)}
                      >
                        {busy === plan
                          ? "…"
                          : trial
                            ? t.start(trial)
                            : t.subscribe}
                      </button>
                      <p className={`plus-terms${isIos() ? " clear" : ""}`}>
                        {(isIos() ? t.termsIos : t.terms)(
                          trial,
                          offer.price,
                          unitOf(offer),
                        )}
                      </p>
                    </>
                  )}
                </>
              )}
              {noAdsPrice && !plus && interstitialEnabled() && (
                <div className="plus-noads">
                  <Art name="escudo-sem-anuncios" className="plus-noads-art" />
                  <span className="plus-noads-text">
                    <strong>{t.noAdsTitle}</strong>
                    <small>
                      {noAds ? t.noAdsOwned : t.noAdsSub(PREMIUM.noAdsBonus)}
                    </small>
                  </span>
                  {!noAds && (
                    <button
                      type="button"
                      className="button plus-noads-buy"
                      disabled={!!busy}
                      aria-busy={busy === "noads"}
                      onClick={() => void buyPremium("noads")}
                    >
                      {busy === "noads" ? "…" : noAdsPrice}
                    </button>
                  )}
                </div>
              )}
              <p className="plus-foot">
                <button
                  type="button"
                  className="plus-restore"
                  disabled={!!busy}
                  onClick={async () => {
                    const any = await restorePremium(true);
                    setNote(
                      any
                        ? t.restored
                        : isIos()
                          ? t.nothingToRestoreIos
                          : t.nothingToRestore,
                    );
                  }}
                >
                  {t.restore}
                </button>
                <span>{isIos() ? t.paidByIos : t.paidBy}</span>
              </p>
              {isIos() && (
                <p className="plus-links">
                  <a
                    href={`${SITE_URL}/privacidade/`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t.privacy}
                  </a>
                  <a href={APPLE_TERMS_URL} target="_blank" rel="noreferrer">
                    {t.termsOfUse}
                  </a>
                </p>
              )}
              {note && (
                <p className="plus-note" role="status">
                  {note}
                </p>
              )}
            </>
          )}
        </BottomSheet>
      )}
    </AnimatePresence>
  );
}

let counted = false;

/** Na abertura do app: conta a abertura, busca os preços do Plus e confere as compras da conta Google. Não desenha nada. */
export function PremiumResume() {
  const ready = usePlayer((s) => s.ready);
  useEffect(() => {
    if (!ready) return;
    // Uma vez por abertura (o efeito pode rodar duas vezes no modo de desenvolvimento).
    if (!counted) {
      counted = true;
      usePlayer
        .getState()
        .update((p) => ({ ...p, appOpens: (p.appOpens ?? 0) + 1 }));
    }
    void loadPremium();
    void restorePremium();
  }, [ready]);
  return null;
}

/** Espera entre olhar se a tela inicial está livre (sem outra janela aberta). */
const OPEN_CHECK_MS = 1500;
/** Quantas vezes olhar antes de desistir nesta abertura (tenta de novo na próxima). */
const OPEN_CHECKS = 20;

/**
 * Convite do Plus ao entrar no jogo, para quem já joga há alguns dias (uma vez só; game/premium
 * `plusOpenDue`). Espera a recompensa diária e as outras janelas da tela inicial saírem, para não
 * abrir uma em cima da outra.
 */
export function PlusOpenFlow() {
  const onSale = usePremium(premiumOnSale);
  const due = usePlayer((s) => plusOpenDue(s.player, playDays(s.player)));
  const claimed = usePlayer(
    (s) => rewardOf(s.player.loginReward, today()).claimed,
  );
  useEffect(() => void loadPremium(), []);
  useEffect(() => {
    if (!onSale || !due || !claimed) return;
    let tries = 0;
    const id = window.setInterval(() => {
      if (++tries > OPEN_CHECKS) return window.clearInterval(id);
      // Outra janela (liga, presente, sugestões) ainda na tela: tenta de novo depois.
      if (document.querySelector('[aria-modal="true"]')) return;
      window.clearInterval(id);
      usePlayer.getState().update((p) => ({ ...p, plusOpenShown: true }));
      openPremium("abertura");
    }, OPEN_CHECK_MS);
    return () => window.clearInterval(id);
  }, [onSale, due, claimed]);
  return null;
}
