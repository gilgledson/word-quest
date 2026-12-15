package br.com.wordquest.game;

import android.content.Intent;
import android.net.Uri;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONException;

/**
 * Compras pela Google Play (Play Billing Library). O jogo pede os preços (`products`), abre a tela
 * de pagamento (`buy`), confere a compra no servidor e então:
 * - pacote de moedas (consumível): consome (`consume`), para poder ser comprado de novo;
 * - "Sem anúncios" (único) e a assinatura Plus: confirma (`acknowledge`), sem consumir.
 * Compras pagas que ficaram sem consumir ou confirmar, e as assinaturas ativas, voltam em `pending`.
 * Pagamentos ainda não concluídos (boleto, dinheiro) não são entregues: chegam em `pending` quando
 * forem pagos. `capabilities` diz ao jogo que este app já sabe vender assinatura (os apps antigos
 * não têm o método).
 */
@CapacitorPlugin(name = "Billing")
public class BillingPlugin extends Plugin {
  private BillingClient client;
  private final Map<String, ProductDetails> details = new HashMap<>();
  /** Página da assinatura na Play, para "Gerenciar assinatura". */
  private static final String SUBS_PAGE = "https://play.google.com/store/account/subscriptions";
  /** A chamada `buy` esperando o fim da tela de pagamento. */
  private PluginCall buying;
  /** Produto e plano da compra em andamento, para a Meta saber o valor quando ela for paga. */
  private String buyingId;
  private String buyingOffer;

  @Override
  public void load() {
    client = BillingClient
      .newBuilder(getContext())
      .setListener(this::onPurchases)
      .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
      .enableAutoServiceReconnection()
      .build();
  }

  /** Conecta à Play (se ainda não) e roda `then`; sem Play, rejeita a chamada. */
  private void ready(PluginCall call, Runnable then) {
    if (client.isReady()) {
      then.run();
      return;
    }
    client.startConnection(
      new BillingClientStateListener() {
        @Override
        public void onBillingSetupFinished(BillingResult result) {
          if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) then.run();
          else call.reject("play " + result.getResponseCode());
        }

        @Override
        public void onBillingServiceDisconnected() {
          /* A próxima chamada conecta de novo. */
        }
      }
    );
  }

  @PluginMethod
  public void capabilities(PluginCall call) {
    JSObject ret = new JSObject();
    ret.put("subs", true);
    call.resolve(ret);
  }

  private static List<String> strings(PluginCall call, String key) {
    try {
      return call.getArray(key, new JSArray()).toList();
    } catch (JSONException e) {
      return null;
    }
  }

  private static List<QueryProductDetailsParams.Product> productList(List<String> ids, String type) {
    List<QueryProductDetailsParams.Product> list = new ArrayList<>();
    for (String id : ids) list.add(
      QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(type).build()
    );
    return list;
  }

  /**
   * Preços: `ids` são produtos únicos (pacotes, "Sem anúncios"), `subs` são assinaturas. Cada plano
   * de assinatura (mensal, anual) volta à parte, com a oferta a usar na compra (`offerToken`): a do
   * teste grátis quando o jogador ainda tem direito a ela (a Play só a manda nesse caso), senão a do
   * plano básico.
   */
  @PluginMethod
  public void products(PluginCall call) {
    List<String> ids = strings(call, "ids");
    List<String> subs = strings(call, "subs");
    if (ids == null || subs == null) {
      call.reject("ids");
      return;
    }
    JSArray out = new JSArray();
    JSArray plans = new JSArray();
    ready(
      call,
      () ->
        queryDetails(
          call,
          ids,
          BillingClient.ProductType.INAPP,
          inapp -> {
            for (ProductDetails d : inapp) {
              ProductDetails.OneTimePurchaseOfferDetails offer = d.getOneTimePurchaseOfferDetails();
              if (offer == null) continue;
              details.put(d.getProductId(), d);
              JSObject p = new JSObject();
              p.put("id", d.getProductId());
              p.put("price", offer.getFormattedPrice());
              out.put(p);
            }
            queryDetails(
              call,
              subs,
              BillingClient.ProductType.SUBS,
              found -> {
                for (ProductDetails d : found) {
                  details.put(d.getProductId(), d);
                  List<ProductDetails.SubscriptionOfferDetails> offers = d.getSubscriptionOfferDetails();
                  if (offers == null) continue;
                  Map<String, JSObject> byPlan = new HashMap<>();
                  for (ProductDetails.SubscriptionOfferDetails o : offers) {
                    List<ProductDetails.PricingPhase> phases = o.getPricingPhases().getPricingPhaseList();
                    if (phases.isEmpty()) continue;
                    ProductDetails.PricingPhase last = phases.get(phases.size() - 1);
                    ProductDetails.PricingPhase first = phases.get(0);
                    boolean trial = phases.size() > 1 && first.getPriceAmountMicros() == 0;
                    JSObject had = byPlan.get(o.getBasePlanId());
                    // A oferta de teste grátis tem a vez sobre o plano básico.
                    if (had != null && (had.optBoolean("trial") || !trial)) continue;
                    JSObject p = new JSObject();
                    p.put("id", d.getProductId());
                    p.put("plan", o.getBasePlanId());
                    p.put("offerToken", o.getOfferToken());
                    p.put("price", last.getFormattedPrice());
                    p.put("micros", last.getPriceAmountMicros());
                    p.put("currency", last.getPriceCurrencyCode());
                    p.put("period", last.getBillingPeriod());
                    p.put("trial", trial);
                    if (trial) p.put("trialPeriod", first.getBillingPeriod());
                    byPlan.put(o.getBasePlanId(), p);
                  }
                  for (JSObject p : byPlan.values()) plans.put(p);
                }
                JSObject ret = new JSObject();
                ret.put("products", out);
                ret.put("plans", plans);
                call.resolve(ret);
              }
            );
          }
        )
    );
  }

  private interface Found {
    void run(List<ProductDetails> list);
  }

  /** Detalhes dos produtos de um tipo (lista vazia: segue sem perguntar à Play). */
  private void queryDetails(PluginCall call, List<String> ids, String type, Found then) {
    if (ids.isEmpty()) {
      then.run(new ArrayList<>());
      return;
    }
    client.queryProductDetailsAsync(
      QueryProductDetailsParams.newBuilder().setProductList(productList(ids, type)).build(),
      (result, found) -> {
        if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
          call.reject("play " + result.getResponseCode());
          return;
        }
        then.run(found.getProductDetailsList());
      }
    );
  }

  @PluginMethod
  public void buy(PluginCall call) {
    String id = call.getString("id", "");
    ProductDetails d = details.get(id);
    if (d == null || getActivity() == null) {
      call.reject("produto");
      return;
    }
    if (buying != null) {
      call.reject("ocupado");
      return;
    }
    ready(
      call,
      () -> {
        List<BillingFlowParams.ProductDetailsParams> list = new ArrayList<>();
        BillingFlowParams.ProductDetailsParams.Builder item = BillingFlowParams.ProductDetailsParams
          .newBuilder()
          .setProductDetails(d);
        // Assinatura: o plano escolhido (mensal, anual), com ou sem o teste grátis.
        String offerToken = call.getString("offerToken", "");
        if (offerToken != null && !offerToken.isEmpty()) item.setOfferToken(offerToken);
        list.add(item.build());
        buying = call;
        buyingId = id;
        buyingOffer = offerToken;
        call.setKeepAlive(true);
        BillingResult r = client.launchBillingFlow(
          getActivity(),
          BillingFlowParams.newBuilder().setProductDetailsParamsList(list).build()
        );
        if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) finish(r, null);
      }
    );
  }

  /** Resposta da tela de pagamento. */
  private void onPurchases(BillingResult result, List<Purchase> purchases) {
    Purchase paid = null;
    if (purchases != null) for (Purchase p : purchases) if (
      p.getPurchaseState() == Purchase.PurchaseState.PURCHASED
    ) paid = p;
    if (
      paid != null &&
      buyingId != null &&
      result.getResponseCode() == BillingClient.BillingResponseCode.OK &&
      paid.getProducts().contains(buyingId)
    ) {
      MetaEvents.purchase(getContext(), details.get(buyingId), buyingOffer);
      AppsFlyerPurchases.send(getContext(), details.get(buyingId), paid, buyingOffer);
    }
    buyingId = null;
    buyingOffer = null;
    finish(result, paid);
  }

  private void finish(BillingResult result, Purchase paid) {
    PluginCall call = buying;
    buying = null;
    if (call == null) return;
    call.setKeepAlive(false);
    int code = result.getResponseCode();
    JSObject ret = new JSObject();
    if (code == BillingClient.BillingResponseCode.OK && paid != null) {
      ret.put("purchase", toJs(paid));
      call.resolve(ret);
    } else if (
      code == BillingClient.BillingResponseCode.USER_CANCELED ||
      // Pagamento pendente (boleto, dinheiro): nada a entregar agora; chega em `pending` quando pago.
      code == BillingClient.BillingResponseCode.OK
    ) {
      ret.put("cancelled", true);
      // O jogo registra o motivo: o jogador fechou a tela ou o pagamento ficou pendente.
      ret.put("reason", code == BillingClient.BillingResponseCode.USER_CANCELED ? "user" : "pending");
      call.resolve(ret);
    } else {
      call.reject("play " + code);
    }
  }

  /** Compras pagas ainda não consumidas ou confirmadas, e as assinaturas ativas. */
  @PluginMethod
  public void pending(PluginCall call) {
    JSArray out = new JSArray();
    ready(
      call,
      () ->
        queryOwned(
          call,
          BillingClient.ProductType.INAPP,
          out,
          () -> queryOwned(call, BillingClient.ProductType.SUBS, out, () -> {
            JSObject ret = new JSObject();
            ret.put("purchases", out);
            call.resolve(ret);
          })
        )
    );
  }

  private void queryOwned(PluginCall call, String type, JSArray out, Runnable then) {
    client.queryPurchasesAsync(
      QueryPurchasesParams.newBuilder().setProductType(type).build(),
      (result, list) -> {
        if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
          call.reject("play " + result.getResponseCode());
          return;
        }
        for (Purchase p : list) if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) out.put(
          toJs(p)
        );
        then.run();
      }
    );
  }

  /** Confirma uma compra que não se consome ("Sem anúncios", assinatura) depois de entregue. */
  @PluginMethod
  public void acknowledge(PluginCall call) {
    String token = call.getString("token", "");
    if (token.isEmpty()) {
      call.reject("token");
      return;
    }
    ready(
      call,
      () ->
        client.acknowledgePurchase(
          AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(),
          result -> {
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) call.resolve();
            else call.reject("play " + result.getResponseCode());
          }
        )
    );
  }

  /** Abre a página da assinatura na Play (cancelar, trocar de plano, forma de pagamento). */
  @PluginMethod
  public void manage(PluginCall call) {
    String id = call.getString("id", "");
    String url = SUBS_PAGE;
    if (id != null && !id.isEmpty()) url += "?sku=" + Uri.encode(id) + "&package=" + getContext().getPackageName();
    try {
      Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject("abrir");
    }
  }

  @PluginMethod
  public void consume(PluginCall call) {
    String token = call.getString("token", "");
    if (token.isEmpty()) {
      call.reject("token");
      return;
    }
    ready(
      call,
      () ->
        client.consumeAsync(
          ConsumeParams.newBuilder().setPurchaseToken(token).build(),
          (result, t) -> {
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) call.resolve();
            else call.reject("play " + result.getResponseCode());
          }
        )
    );
  }

  private static JSObject toJs(Purchase p) {
    JSObject o = new JSObject();
    List<String> ids = p.getProducts();
    o.put("productId", ids.isEmpty() ? "" : ids.get(0));
    o.put("token", p.getPurchaseToken());
    // Compras de teste da Play não têm número de pedido: o token serve de identificação.
    String order = p.getOrderId();
    o.put("orderId", order == null || order.isEmpty() ? p.getPurchaseToken() : order);
    o.put("acknowledged", p.isAcknowledged());
    o.put("autoRenewing", p.isAutoRenewing());
    return o;
  }
}
