package br.com.wordquest.game;

import android.content.Context;
import android.os.Bundle;
import android.util.Log;
import androidx.annotation.Nullable;
import com.android.billingclient.api.ProductDetails;
import com.facebook.FacebookSdk;
import com.facebook.appevents.AppEventsConstants;
import com.facebook.appevents.AppEventsLogger;
import java.math.BigDecimal;
import java.util.Currency;
import java.util.List;

/**
 * Eventos para a Meta (campanhas no Meta Ads e o teste do Appodeal Accelerator). Instalação e
 * abertura do app a própria Meta mede; aqui vão só os marcos que servem de meta de campanha:
 * - tutorial concluído (evento padrão "Concluiu o tutorial");
 * - D1: abriu o app no dia seguinte ao da instalação (`d1_open`);
 * - jogador fiel: voltou em outro dia (`second_day_duel`, o mesmo evento do Google Ads);
 * - compras pela Play, com valor e moeda (pacote de moedas, "Sem anúncios", Plus ou teste grátis).
 *
 * Nada sai sem o id do app da Meta (res/values/strings.xml) nem no build de teste (.teste), em que
 * o registro automático fica desligado no manifesto. As compras automáticas da Meta não acompanham
 * a Play Billing 8, por isso o valor vai daqui (no app da Meta, deixe "registrar compras no app
 * automaticamente" desligado para não contar duas vezes).
 */
final class MetaEvents {
  private static final String TAG = "MetaEvents";
  /** Eventos do jogo (telemetry.ts) que também vão à Meta, com o nome que a Meta entende. */
  private static String metaName(String name) {
    switch (name) {
      case "tutorial_complete":
        return AppEventsConstants.EVENT_NAME_COMPLETED_TUTORIAL;
      case "second_day_duel":
        return "second_day_duel";
      case "d1_open":
        return "d1_open";
      default:
        return null;
    }
  }

  private MetaEvents() {}

  /** O SDK da Meta está pronto e pode enviar (build da loja, com o id do app). */
  private static boolean ready() {
    try {
      if (!FacebookSdk.isInitialized()) return false;
      String id = FacebookSdk.getApplicationId();
      return id != null && !id.isEmpty() && FacebookSdk.getAutoLogAppEventsEnabled();
    } catch (Exception e) {
      return false;
    }
  }

  private static @Nullable AppEventsLogger logger(Context context) {
    if (!ready()) return null;
    try {
      return AppEventsLogger.newLogger(context.getApplicationContext());
    } catch (Exception e) {
      Log.w(TAG, "logger", e);
      return null;
    }
  }

  /** Repassa à Meta um evento do jogo, se ele for um dos marcos acima. */
  static void track(Context context, String name) {
    String meta = metaName(name);
    if (meta == null) return;
    AppEventsLogger log = logger(context);
    if (log == null) return;
    try {
      log.logEvent(meta);
    } catch (Exception e) {
      Log.w(TAG, "track " + name, e);
    }
  }

  /**
   * Compra paga na tela da Play. `offerToken` é o plano de assinatura escolhido (vazio: produto
   * único). Assinatura que começa com teste grátis vira "Iniciou teste"; o resto, compra com valor.
   */
  static void purchase(Context context, @Nullable ProductDetails d, @Nullable String offerToken) {
    if (d == null) return;
    AppEventsLogger log = logger(context);
    if (log == null) return;
    try {
      Bundle params = new Bundle();
      params.putString(AppEventsConstants.EVENT_PARAM_CONTENT_ID, d.getProductId());
      ProductDetails.OneTimePurchaseOfferDetails once = d.getOneTimePurchaseOfferDetails();
      if (once != null) {
        log.logPurchase(money(once.getPriceAmountMicros()), Currency.getInstance(once.getPriceCurrencyCode()), params);
        return;
      }
      ProductDetails.SubscriptionOfferDetails offer = offerOf(d, offerToken);
      if (offer == null) return;
      List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
      if (phases.isEmpty()) return;
      ProductDetails.PricingPhase first = phases.get(0);
      ProductDetails.PricingPhase last = phases.get(phases.size() - 1);
      params.putString(AppEventsConstants.EVENT_PARAM_CURRENCY, last.getPriceCurrencyCode());
      if (first.getPriceAmountMicros() == 0) {
        // Teste grátis: o valor é o que ele vai pagar se ficar (a Meta usa como valor previsto).
        log.logEvent(AppEventsConstants.EVENT_NAME_START_TRIAL, micros(last.getPriceAmountMicros()), params);
      } else {
        log.logEvent(AppEventsConstants.EVENT_NAME_SUBSCRIBE, micros(first.getPriceAmountMicros()), params);
        log.logPurchase(money(first.getPriceAmountMicros()), Currency.getInstance(first.getPriceCurrencyCode()), params);
      }
    } catch (Exception e) {
      Log.w(TAG, "purchase", e);
    }
  }

  private static @Nullable ProductDetails.SubscriptionOfferDetails offerOf(ProductDetails d, @Nullable String token) {
    List<ProductDetails.SubscriptionOfferDetails> offers = d.getSubscriptionOfferDetails();
    if (offers == null || offers.isEmpty()) return null;
    if (token != null) for (ProductDetails.SubscriptionOfferDetails o : offers) if (token.equals(o.getOfferToken())) return o;
    return offers.get(0);
  }

  private static double micros(long micros) {
    return micros / 1_000_000.0;
  }

  private static BigDecimal money(long micros) {
    return BigDecimal.valueOf(micros, 6);
  }
}
