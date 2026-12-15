package br.com.wordquest.game;

import android.content.Context;
import android.util.Log;
import androidx.annotation.Nullable;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.appodeal.ads.Appodeal;
import com.appodeal.ads.inapp.InAppPurchase;
import com.appodeal.ads.inapp.InAppPurchaseValidateCallback;
import com.appodeal.ads.service.ServiceError;
import java.util.List;
import java.util.Locale;

/**
 * Compras pagas na Play para o AppsFlyer, pelo Appodeal (o adaptador do AppsFlyer confere a compra
 * com a chave de licença da Play e a soma à receita da campanha que trouxe o jogador). A receita
 * dos vídeos o adaptador já envia sozinho. Sem a chave de licença (res/values/strings.xml) nada vai.
 */
final class AppsFlyerPurchases {
  private static final String TAG = "AppsFlyerPurchases";

  private AppsFlyerPurchases() {}

  static void send(Context context, @Nullable ProductDetails d, Purchase p, @Nullable String offerToken) {
    if (d == null) return;
    try {
      String key = context.getString(R.string.play_license_key);
      if (key.isEmpty()) return;
      long micros;
      String currency;
      boolean subscription;
      ProductDetails.OneTimePurchaseOfferDetails once = d.getOneTimePurchaseOfferDetails();
      if (once != null) {
        micros = once.getPriceAmountMicros();
        currency = once.getPriceCurrencyCode();
        subscription = false;
      } else {
        ProductDetails.PricingPhase first = firstPhase(d, offerToken);
        if (first == null) return;
        micros = first.getPriceAmountMicros();
        currency = first.getPriceCurrencyCode();
        subscription = true;
      }
      InAppPurchase purchase = (subscription ? InAppPurchase.newSubscriptionBuilder() : InAppPurchase.newInAppBuilder())
        .withPublicKey(key)
        .withSignature(p.getSignature())
        .withPurchaseData(p.getOriginalJson())
        .withPurchaseToken(p.getPurchaseToken())
        .withPurchaseTimestamp(p.getPurchaseTime())
        .withOrderId(p.getOrderId() == null ? "" : p.getOrderId())
        .withSku(d.getProductId())
        .withPrice(String.format(Locale.US, "%.2f", micros / 1_000_000.0))
        .withCurrency(currency)
        .build();
      Appodeal.validateInAppPurchase(
        context.getApplicationContext(),
        purchase,
        new InAppPurchaseValidateCallback() {
          @Override
          public void onInAppPurchaseValidateSuccess(InAppPurchase purchase, @Nullable List<ServiceError> errors) {}

          @Override
          public void onInAppPurchaseValidateFail(InAppPurchase purchase, List<ServiceError> errors) {
            Log.w(TAG, "validate " + errors);
          }
        }
      );
    } catch (Exception e) {
      Log.w(TAG, "send", e);
    }
  }

  /** Primeira fase de preço do plano escolhido (preço 0 no teste grátis). */
  private static @Nullable ProductDetails.PricingPhase firstPhase(ProductDetails d, @Nullable String token) {
    List<ProductDetails.SubscriptionOfferDetails> offers = d.getSubscriptionOfferDetails();
    if (offers == null || offers.isEmpty()) return null;
    ProductDetails.SubscriptionOfferDetails chosen = offers.get(0);
    if (token != null) for (ProductDetails.SubscriptionOfferDetails o : offers) if (token.equals(o.getOfferToken())) chosen = o;
    List<ProductDetails.PricingPhase> phases = chosen.getPricingPhases().getPricingPhaseList();
    return phases.isEmpty() ? null : phases.get(0);
  }
}
