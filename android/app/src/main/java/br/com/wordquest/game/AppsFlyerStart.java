package br.com.wordquest.game;

import android.content.Context;
import android.content.SharedPreferences;
import android.preference.PreferenceManager;
import android.telephony.TelephonyManager;
import android.text.TextUtils;
import android.util.Log;
import com.appsflyer.AppsFlyerLib;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Liga o AppsFlyer sozinho, na abertura do app (WordQuestApp.onCreate), sem esperar o Appodeal.
 *
 * <p>Antes ele só subia junto com o Appodeal: 2 s depois da primeira tela, depois do consentimento
 * e uma vez por abertura. Quem saía antes disso não virava instalação, e quem voltava no dia
 * seguinte e saía logo não contava como retido. O Appodeal Accelerator mede D1/D7 pelo AppsFlyer,
 * então o D1 deles ficava abaixo do nosso no GA4 (22/12: 16,7% × 21%; 23/12: 11,3% × 21%).
 *
 * <p>Ligado aqui, o AppsFlyer acompanha o ciclo de vida do app e conta cada abertura, inclusive a
 * volta do segundo plano. O Appodeal continua chamando init/start do AppsFlyer depois (com a mesma
 * chave e o ouvinte dele), como antes.
 *
 * <p>Europa (GDPR): não liga antes do consentimento. Se o aparelho é de um país do EEE/Reino
 * Unido/Suíça e ainda não há resposta TCF gravada, fica para o Appodeal, depois do formulário, como
 * antes. Com a resposta gravada, liga já na abertura e lê o consentimento TCF.
 */
final class AppsFlyerStart {
  private static final String TAG = "AppsFlyerStart";

  /** Chave do SDK do AppsFlyer (dev key "wordquest1", sem revogação automática): é feita para ir no app. */
  static final String DEV_KEY = "QX7Kmgv7TQLpXPCqKgoKpZ";

  private static final Set<String> GDPR =
      new HashSet<>(
          Arrays.asList(
              "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
              "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS",
              "LI", "NO", "GB", "CH"));

  private AppsFlyerStart() {}

  static void early(Context context) {
    if (TextUtils.isEmpty(DEV_KEY)) return;
    if (Robots.isTestLab(context)) return;
    try {
      if (waitsForConsent(context)) return;
      AppsFlyerLib af = AppsFlyerLib.getInstance();
      // Log do AppsFlyer só no APK de teste (.teste, depurável).
      af.setDebugLog(
          (context.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);
      // Lê o consentimento TCF (Europa) gravado pelo formulário do Appodeal/Google, como o Appodeal.
      af.enableTCFDataCollection(true);
      af.init(DEV_KEY, null, context);
      af.start(context);
    } catch (Exception e) {
      Log.w(TAG, "start", e);
    }
  }

  /** Aparelho da Europa ainda sem resposta de consentimento: fica para o Appodeal, como antes. */
  static boolean waitsForConsent(Context context) {
    SharedPreferences prefs = PreferenceManager.getDefaultSharedPreferences(context);
    int applies = readInt(prefs, "IABTCF_gdprApplies", -1);
    String tc = prefs.getString("IABTCF_TCString", "");
    boolean answered = !TextUtils.isEmpty(tc);
    if (applies == 1) return !answered;
    if (applies == 0) return false;
    // Primeira abertura: o formulário ainda não disse se o GDPR vale aqui. Decide pelo país.
    return GDPR.contains(country(context)) && !answered;
  }

  private static int readInt(SharedPreferences prefs, String key, int fallback) {
    try {
      return prefs.getInt(key, fallback);
    } catch (ClassCastException e) {
      try {
        return Integer.parseInt(prefs.getString(key, String.valueOf(fallback)));
      } catch (Exception ignored) {
        return fallback;
      }
    }
  }

  /** País do chip, da rede ou, sem eles, do idioma do aparelho (em maiúsculas). */
  private static String country(Context context) {
    String c = "";
    try {
      TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
      if (tm != null) {
        c = tm.getSimCountryIso();
        if (TextUtils.isEmpty(c)) c = tm.getNetworkCountryIso();
      }
    } catch (Exception ignored) {
    }
    if (TextUtils.isEmpty(c)) c = Locale.getDefault().getCountry();
    return c == null ? "" : c.toUpperCase(Locale.ROOT);
  }
}
