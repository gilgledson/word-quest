package br.com.wordquest.game;

import android.content.Context;
import android.provider.Settings;
import android.util.Log;
import com.facebook.FacebookSdk;
import com.google.firebase.analytics.FirebaseAnalytics;

/**
 * Robôs do relatório de pré-lançamento da Play (Firebase Test Lab). Eles abrem o app e tocam em
 * tudo a cada versão enviada à loja, e entravam no GA4 como jogadores novos (OnePlus8Pro sem
 * cidade, sdk_gphone em Reston/Atlanta), puxando o D1 para baixo. Neles a medição fica desligada:
 * Analytics, eventos da Meta e AppsFlyer. Os anúncios já usam o modo de teste (AdMediationPlugin).
 */
final class Robots {
  private static final String TAG = "Robots";
  private static Boolean testLab;

  private Robots() {}

  /** Aparelho do Firebase Test Lab: o sinal que o Google recomenda para reconhecer os robôs. */
  static boolean isTestLab(Context context) {
    if (testLab == null) {
      boolean found = false;
      try {
        found =
            "true"
                .equals(
                    Settings.System.getString(context.getContentResolver(), "firebase.test.lab"));
      } catch (Exception ignored) {
      }
      testLab = found;
    }
    return testLab;
  }

  /** Desliga a medição no robô, o mais cedo possível (WordQuestApp.onCreate). */
  static void muteMeasurement(Context context) {
    if (!isTestLab(context)) return;
    try {
      FirebaseAnalytics.getInstance(context).setAnalyticsCollectionEnabled(false);
    } catch (Exception e) {
      Log.w(TAG, "analytics", e);
    }
    try {
      FacebookSdk.setAutoLogAppEventsEnabled(false);
      FacebookSdk.setAdvertiserIDCollectionEnabled(false);
    } catch (Exception e) {
      Log.w(TAG, "meta", e);
    }
    // O AppsFlyer vem pelo Appodeal (não é dependência direta): por reflexão, sem quebrar se faltar.
    try {
      Class<?> lib = Class.forName("com.appsflyer.AppsFlyerLib");
      Object af = lib.getMethod("getInstance").invoke(null);
      lib.getMethod("stop", boolean.class, Context.class).invoke(af, true, context);
    } catch (Exception e) {
      Log.w(TAG, "appsflyer", e);
    }
  }
}
