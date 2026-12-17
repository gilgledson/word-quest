package br.com.wordquest.game;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.provider.Settings;
import androidx.annotation.Nullable;
import com.appodeal.ads.Appodeal;
import com.appodeal.ads.InterstitialCallbacks;
import com.appodeal.ads.RewardedVideoCallbacks;
import com.appodeal.ads.initializing.ApdInitializationCallback;
import com.appodeal.ads.initializing.ApdInitializationError;
import com.appodeal.consent.ConsentInfoUpdateCallback;
import com.appodeal.consent.ConsentManager;
import com.appodeal.consent.ConsentManagerError;
import com.appodeal.consent.ConsentStatus;
import com.appodeal.consent.ConsentUpdateRequestParameters;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

/**
 * Vídeos do jogo pelo Appodeal (mediação: AdMob, AppLovin, Unity, Mintegral e outras redes
 * disputam cada anúncio). Substitui o plugin do AdMob a partir da versão da loja que traz este
 * plugin; as versões antigas continuam com o AdMob direto (o jogo escolhe pelo plugin disponível).
 *
 * Antes de iniciar, o jogo já pediu o consentimento pelo formulário do Google (UMP, só na Europa);
 * no Brasil (LGPD) é o Appodeal que mostra o formulário dele. Aqui o formulário é pedido pelo
 * mesmo gerenciador de consentimento do Appodeal logo antes do `initialize` (o fluxo manual da
 * documentação), só para o jogo saber quando ele aparece e quando fecha; com a resposta já dada,
 * o `initialize` não mostra de novo. Os vídeos ficam em cache automático: o SDK carrega o próximo
 * e tenta de novo sozinho.
 *
 * Eventos para o jogo: `loaded` e `failedToLoad`, com `type` ("rewarded" ou "interstitial"), e
 * `consent`, com `stage` ("required", "shown", "closed", "not_required" ou "error") e `status`.
 */
@CapacitorPlugin(name = "AdMediation")
public class AdMediationPlugin extends Plugin {
  /** Chave do app WordQuest no painel do Appodeal (vai dentro do app, como o ID do AdMob). */
  private static final String APP_KEY = "45b12d1e8f49cb2a13ee30a9970390084b7548c2566250ab";

  private boolean started = false;
  private @Nullable PluginCall rewardedCall;
  private @Nullable PluginCall interstitialCall;
  private boolean rewardedFinished = false;

  private static String typeName(int type) {
    return type == Appodeal.REWARDED_VIDEO ? "rewarded" : "interstitial";
  }

  private static int typeOf(PluginCall call) {
    return "interstitial".equals(call.getString("type"))
        ? Appodeal.INTERSTITIAL
        : Appodeal.REWARDED_VIDEO;
  }

  private void emit(String event, int type) {
    JSObject data = new JSObject();
    data.put("type", typeName(type));
    notifyListeners(event, data);
  }

  /**
   * Aparelho do Firebase Test Lab, onde rodam os robôs do relatório de pré-lançamento da Play.
   * É o sinal que o Google recomenda para não mostrar anúncios reais a eles.
   */
  private boolean isTestLab() {
    try {
      return "true"
          .equals(Settings.System.getString(getContext().getContentResolver(), "firebase.test.lab"));
    } catch (Exception e) {
      return false;
    }
  }

  /** Inicia o SDK uma vez e devolve os erros das redes, se houver. */
  @PluginMethod
  public void initialize(PluginCall call) {
    Activity activity = getActivity();
    if (activity == null) {
      call.reject("no_activity");
      return;
    }
    if (started) {
      call.resolve(new JSObject().put("errors", new JSArray()));
      return;
    }
    started = true;
    boolean debuggable =
        (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    // Build de teste (.teste) e robôs de teste da Play: anúncios de teste do Appodeal, nunca os
    // reais. Os robôs do relatório de pré-lançamento tocam em tudo, inclusive nos anúncios, e o
    // AdMob conta isso como tráfego inválido.
    Appodeal.setTesting(isTestLab() || call.getBoolean("testing", debuggable));
    if (debuggable) Appodeal.setLogLevel(com.appodeal.ads.utils.Log.LogLevel.verbose);
    Appodeal.setRewardedVideoCallbacks(rewardedCallbacks);
    Appodeal.setInterstitialCallbacks(interstitialCallbacks);
    askConsent(activity, () -> startSdk(activity, call));
  }

  private void emitConsent(String stage, @Nullable String detail) {
    JSObject data = new JSObject();
    data.put("stage", stage);
    String status = "unknown";
    try {
      status = ConsentManager.getStatus().getStatusName();
    } catch (Exception ignored) {
    }
    data.put("status", status);
    if (detail != null) data.put("detail", detail);
    notifyListeners("consent", data);
  }

  /**
   * Pede o formulário de consentimento do Appodeal e avisa o jogo de cada passo. Qualquer falha
   * segue para o início do SDK, que cuida do consentimento como antes; `next` roda uma vez só.
   */
  private void askConsent(Activity activity, Runnable next) {
    final boolean[] done = {false};
    Runnable once =
        () ->
            activity.runOnUiThread(
                () -> {
                  if (done[0]) return;
                  done[0] = true;
                  next.run();
                });
    try {
      ConsentManager.requestConsentInfoUpdate(
          new ConsentUpdateRequestParameters(
              activity, APP_KEY, false, "Appodeal", Appodeal.getVersion()),
          new ConsentInfoUpdateCallback() {
            @Override
            public void onUpdated() {
              if (ConsentManager.getStatus() != ConsentStatus.Required) {
                emitConsent("not_required", null);
                once.run();
                return;
              }
              emitConsent("required", null);
              ConsentManager.load(
                  activity,
                  form ->
                      activity.runOnUiThread(
                          () -> {
                            try {
                              emitConsent("shown", null);
                              form.show(
                                  activity,
                                  error -> {
                                    emitConsent(
                                        error == null ? "closed" : "error", message(error));
                                    once.run();
                                  });
                            } catch (Exception e) {
                              emitConsent("error", String.valueOf(e.getMessage()));
                              once.run();
                            }
                          }),
                  error -> {
                    emitConsent("error", message(error));
                    once.run();
                  });
            }

            @Override
            public void onFailed(ConsentManagerError error) {
              emitConsent("error", message(error));
              once.run();
            }
          });
    } catch (Exception e) {
      emitConsent("error", String.valueOf(e.getMessage()));
      once.run();
    }
  }

  private static @Nullable String message(@Nullable ConsentManagerError error) {
    return error == null ? null : String.valueOf(error.getMessage());
  }

  private void startSdk(Activity activity, PluginCall call) {
    Appodeal.initialize(
        activity,
        APP_KEY,
        Appodeal.REWARDED_VIDEO | Appodeal.INTERSTITIAL,
        new ApdInitializationCallback() {
          @Override
          public void onInitializationFinished(@Nullable List<ApdInitializationError> errors) {
            AppsFlyerEvents.flush();
            JSArray list = new JSArray();
            if (errors != null)
              for (ApdInitializationError e : errors) list.put(String.valueOf(e.getMessage()));
            call.resolve(new JSObject().put("errors", list));
          }
        });
  }

  /** Há um vídeo pronto para tocar agora. */
  @PluginMethod
  public void isLoaded(PluginCall call) {
    int type = typeOf(call);
    call.resolve(new JSObject().put("loaded", started && Appodeal.isLoaded(type)));
  }

  /** Toca o vídeo premiado; responde quando fecha, dizendo se foi assistido até o fim. */
  @PluginMethod
  public void showRewarded(PluginCall call) {
    show(call, Appodeal.REWARDED_VIDEO);
  }

  /** Toca o vídeo de tela cheia; responde quando fecha. */
  @PluginMethod
  public void showInterstitial(PluginCall call) {
    show(call, Appodeal.INTERSTITIAL);
  }

  private void show(PluginCall call, int type) {
    Activity activity = getActivity();
    if (!started || activity == null || !Appodeal.isLoaded(type)) {
      call.resolve(result(false, false, "not_ready"));
      return;
    }
    if (type == Appodeal.REWARDED_VIDEO) {
      finish(rewardedCall, result(false, false, "replaced"));
      rewardedCall = call;
      rewardedFinished = false;
    } else {
      finish(interstitialCall, result(false, false, "replaced"));
      interstitialCall = call;
    }
    boolean ok;
    try {
      ok = Appodeal.show(activity, type);
    } catch (Exception e) {
      ok = false;
    }
    if (!ok) {
      if (type == Appodeal.REWARDED_VIDEO) rewardedCall = null;
      else interstitialCall = null;
      finish(call, result(false, false, "show_failed"));
    }
  }

  private static JSObject result(boolean shown, boolean earned, @Nullable String reason) {
    JSObject r = new JSObject();
    r.put("shown", shown);
    r.put("earned", earned);
    if (reason != null) r.put("reason", reason);
    return r;
  }

  private static void finish(@Nullable PluginCall call, JSObject r) {
    if (call != null) call.resolve(r);
  }

  private final RewardedVideoCallbacks rewardedCallbacks =
      new RewardedVideoCallbacks() {
        @Override
        public void onRewardedVideoLoaded(boolean isPrecache) {
          emit("loaded", Appodeal.REWARDED_VIDEO);
        }

        @Override
        public void onRewardedVideoFailedToLoad() {
          emit("failedToLoad", Appodeal.REWARDED_VIDEO);
        }

        @Override
        public void onRewardedVideoShown() {}

        @Override
        public void onRewardedVideoShowFailed() {
          PluginCall c = rewardedCall;
          rewardedCall = null;
          finish(c, result(false, false, "show_failed"));
        }

        @Override
        public void onRewardedVideoClicked() {}

        @Override
        public void onRewardedVideoFinished(double amount, String name) {
          rewardedFinished = true;
        }

        @Override
        public void onRewardedVideoClosed(boolean finished) {
          PluginCall c = rewardedCall;
          rewardedCall = null;
          boolean earned = finished || rewardedFinished;
          finish(c, result(true, earned, earned ? null : "closed_early"));
        }

        @Override
        public void onRewardedVideoExpired() {}
      };

  private final InterstitialCallbacks interstitialCallbacks =
      new InterstitialCallbacks() {
        @Override
        public void onInterstitialLoaded(boolean isPrecache) {
          emit("loaded", Appodeal.INTERSTITIAL);
        }

        @Override
        public void onInterstitialFailedToLoad() {
          emit("failedToLoad", Appodeal.INTERSTITIAL);
        }

        @Override
        public void onInterstitialShown() {}

        @Override
        public void onInterstitialShowFailed() {
          PluginCall c = interstitialCall;
          interstitialCall = null;
          finish(c, result(false, false, "show_failed"));
        }

        @Override
        public void onInterstitialClicked() {}

        @Override
        public void onInterstitialClosed() {
          PluginCall c = interstitialCall;
          interstitialCall = null;
          finish(c, result(true, false, null));
        }

        @Override
        public void onInterstitialExpired() {}
      };
}
