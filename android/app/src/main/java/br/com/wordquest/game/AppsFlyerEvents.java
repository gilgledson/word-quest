package br.com.wordquest.game;

import android.util.Log;
import androidx.annotation.Nullable;
import com.appodeal.ads.Appodeal;
import com.appodeal.ads.AppodealServices;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * Marcos de campanha para o AppsFlyer, pelo Appodeal (o adaptador do AppsFlyer vem com o Appodeal;
 * a chave fica no painel do Appodeal). Servem para comparar a qualidade dos jogadores de cada
 * campanha no AppsFlyer:
 * - tutorial concluído (`af_tutorial_completion`, o evento padrão do AppsFlyer);
 * - D1: abriu o app no dia seguinte ao da instalação (`d1_open`);
 * - jogador fiel: voltou em outro dia (`second_day_duel`, o mesmo nome do Google Ads e da Meta).
 *
 * Vai só ao AppsFlyer ({@link AppodealServices#APPSFLYER}): a Meta já recebe esses marcos direto pelo
 * {@link MetaEvents}, e o Firebase pelo {@link TelemetryPlugin}; mandar a todos contaria duas vezes.
 *
 * O Appodeal só liga ao fim da primeira partida, depois do tutorial; o que chega antes espera numa
 * fila curta e sai quando ele termina de ligar ({@link #flush()}).
 */
final class AppsFlyerEvents {
  private static final String TAG = "AppsFlyerEvents";
  private static final int MAX_PENDING = 20;
  private static final List<Object[]> pending = new ArrayList<>();
  private static boolean ready = false;

  private AppsFlyerEvents() {}

  /** Eventos do jogo (telemetry.ts) que também vão ao AppsFlyer, com o nome que ele entende. */
  private static @Nullable String afName(String name) {
    switch (name) {
      case "tutorial_complete":
        return "af_tutorial_completion";
      case "second_day_duel":
        return "second_day_duel";
      case "d1_open":
        return "d1_open";
      default:
        return null;
    }
  }

  /** Repassa ao AppsFlyer um evento do jogo, se ele for um dos marcos acima. */
  static void track(String name, @Nullable JSObject params) {
    String af = afName(name);
    if (af == null) return;
    Map<String, Object> values = new HashMap<>();
    if (params != null) {
      for (Iterator<String> it = params.keys(); it.hasNext(); ) {
        String key = it.next();
        Object value = params.opt(key);
        // O Appodeal só aceita texto e número nos parâmetros.
        if (value instanceof Number || value instanceof String) values.put(key, value);
        else if (value instanceof Boolean) values.put(key, ((Boolean) value) ? 1 : 0);
      }
    }
    synchronized (pending) {
      if (!ready) {
        if (pending.size() < MAX_PENDING) pending.add(new Object[] {af, values});
        return;
      }
    }
    send(af, values);
  }

  /** O Appodeal terminou de ligar: manda o que estava esperando e, daqui em diante, na hora. */
  static void flush() {
    List<Object[]> queued;
    synchronized (pending) {
      ready = true;
      queued = new ArrayList<>(pending);
      pending.clear();
    }
    for (Object[] e : queued) {
      @SuppressWarnings("unchecked")
      Map<String, Object> values = (Map<String, Object>) e[1];
      send((String) e[0], values);
    }
  }

  private static void send(String name, Map<String, Object> values) {
    try {
      Appodeal.logEvent(name, values, AppodealServices.APPSFLYER);
    } catch (Exception e) {
      Log.w(TAG, "send " + name, e);
    }
  }
}
