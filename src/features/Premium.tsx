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
import { Check, Crown } from "lucide-react";
import { BottomSheet } from "../components/BottomSheet";
import {
  isPlus,
  parsePeriod,
  PREMIUM,
  yearlySaving,
  type PlusPlan,
} from "../game/premium";
import { premiumT as t } from "../i18n/screens";
import { locale } from "../i18n";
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
      onClick={() => openPremium("loja")}
    >
      <span className="plus-card-icon" aria-hidden="true">
        <Crown size={26} strokeWidth={2.4} />
      </span>
      <span className="plus-card-text">
        <strong>{t.shopTitle}</strong>
        <small>{t.shopSub}</small>
      </span>
      <span className="plus-card-cta">
        {!plus && days?.unit === "D" ? t.shopTrial(days.n) : t.shopOpen}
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
                <span className="plus-done-icon" aria-hidden="true">
                  <Crown size={56} strokeWidth={2.2} />
                </span>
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
              <ul className="plus-benefits">
                {t.benefits.map((b) => (
                  <li key={b}>
                    <Check size={18} strokeWidth={3} aria-hidden="true" />
                    {b}
                  </li>
                ))}
              </ul>
              {plus && until ? (
                <div className="plus-active">
                  <p>
                    {player.premium?.plusRenews
                      ? t.renews(dateText(until))
                      : t.activeUntil(dateText(until))}
                  </p>
                  <button type="button" className="button" onClick={managePlus}>
                    {t.manage}
                  </button>
                </div>
              ) : (
                <>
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
                          {id === "anual" && saving && (
                            <span className="plus-plan-save">
                              {t.save(saving)}
                            </span>
                          )}
                          <strong>
                            {id === "anual" ? t.yearly : t.monthly}
                          </strong>
                          <span className="plus-plan-price">
                            {t.perPeriod(o.price, unitOf(o))}
                          </span>
                          {o.trial && periodText(o.trialPeriod) && (
                            <small>
                              {t.trialBadge(periodText(o.trialPeriod)!)}
                            </small>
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
                      <p className="plus-terms">
                        {t.terms(trial, offer.price, unitOf(offer))}
                      </p>
                    </>
                  )}
                </>
              )}
              {noAdsPrice && !plus && (
                <div className="plus-noads">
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
              <p className="coin-packs-note">
                {t.paidBy}{" "}
                <button
                  type="button"
                  className="plus-restore"
                  disabled={!!busy}
                  onClick={async () => {
                    const any = await restorePremium(true);
                    setNote(any ? t.restored : t.nothingToRestore);
                  }}
                >
                  {t.restore}
                </button>
              </p>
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

/** Na abertura do app: preços do Plus e as compras da conta Google. Não desenha nada. */
export function PremiumResume() {
  const ready = usePlayer((s) => s.ready);
  useEffect(() => {
    if (!ready) return;
    void loadPremium();
    void restorePremium();
  }, [ready]);
  return null;
}
