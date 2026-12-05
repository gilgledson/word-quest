package br.com.wordquest.game;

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
 * Pacotes de moedas pela Google Play (Play Billing Library, produtos consumíveis). O jogo pede os
 * preços (`products`), abre a tela de pagamento (`buy`), confere a compra no servidor e então a
 * consome (`consume`). Compras pagas que ficaram sem consumir voltam em `pending`. Pagamentos ainda
 * não concluídos (boleto, dinheiro) não são entregues: chegam em `pending` quando forem pagos.
 */
@CapacitorPlugin(name = "Billing")
public class BillingPlugin extends Plugin {
  private BillingClient client;
  private final Map<String, ProductDetails> details = new HashMap<>();
  /** A chamada `buy` esperando o fim da tela de pagamento. */
  private PluginCall buying;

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
  public void products(PluginCall call) {
    List<String> ids;
    try {
      ids = call.getArray("ids", new JSArray()).toList();
    } catch (JSONException e) {
      call.reject("ids");
      return;
    }
    List<QueryProductDetailsParams.Product> list = new ArrayList<>();
    for (String id : ids) list.add(
      QueryProductDetailsParams.Product
        .newBuilder()
        .setProductId(id)
        .setProductType(BillingClient.ProductType.INAPP)
        .build()
    );
    if (list.isEmpty()) {
      JSObject empty = new JSObject();
      empty.put("products", new JSArray());
      call.resolve(empty);
      return;
    }
    ready(
      call,
      () ->
        client.queryProductDetailsAsync(
          QueryProductDetailsParams.newBuilder().setProductList(list).build(),
          (result, found) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
              call.reject("play " + result.getResponseCode());
              return;
            }
            JSArray out = new JSArray();
            for (ProductDetails d : found.getProductDetailsList()) {
              ProductDetails.OneTimePurchaseOfferDetails offer = d.getOneTimePurchaseOfferDetails();
              if (offer == null) continue;
              details.put(d.getProductId(), d);
              JSObject p = new JSObject();
              p.put("id", d.getProductId());
              p.put("price", offer.getFormattedPrice());
              out.put(p);
            }
            JSObject ret = new JSObject();
            ret.put("products", out);
            call.resolve(ret);
          }
        )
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
        list.add(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).build());
        buying = call;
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

  @PluginMethod
  public void pending(PluginCall call) {
    ready(
      call,
      () ->
        client.queryPurchasesAsync(
          QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
          (result, list) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
              call.reject("play " + result.getResponseCode());
              return;
            }
            JSArray out = new JSArray();
            for (Purchase p : list) if (
              p.getPurchaseState() == Purchase.PurchaseState.PURCHASED
            ) out.put(toJs(p));
            JSObject ret = new JSObject();
            ret.put("purchases", out);
            call.resolve(ret);
          }
        )
    );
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
    return o;
  }
}
