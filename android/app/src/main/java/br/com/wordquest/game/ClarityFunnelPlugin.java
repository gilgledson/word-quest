package br.com.wordquest.game;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.microsoft.clarity.Clarity;

/**
 * O que o plugin Cordova do Clarity não expõe: nome da tela e evento personalizado, que viram as
 * etapas dos funis no painel do Clarity (ex.: os passos do tutorial). Sem o Clarity iniciado, o SDK
 * só ignora; a chamada nunca falha para o jogo.
 */
@CapacitorPlugin(name = "ClarityFunnel")
public class ClarityFunnelPlugin extends Plugin {
  @PluginMethod
  public void screen(PluginCall call) {
    String name = call.getString("name");
    try {
      if (name != null && !name.trim().isEmpty()) Clarity.setCurrentScreenName(name);
    } catch (Exception ignored) {
      // Medição é opcional.
    }
    call.resolve();
  }

  @PluginMethod
  public void event(PluginCall call) {
    String name = call.getString("name");
    try {
      if (name != null && !name.trim().isEmpty()) Clarity.sendCustomEvent(name);
    } catch (Exception ignored) {
      // Medição é opcional.
    }
    call.resolve();
  }
}
