package br.com.wordquest.game;

import android.content.pm.ActivityInfo;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    // Tablet (lado menor de 600dp ou mais) fica deitado; celular segue em pé, como no manifesto.
    // Pedido do dono (22/12/2026). No Android 16+ o sistema ignora a trava em telas grandes e o jogador
    // gira à vontade: o jogo tem layout para os dois jeitos (palco deitado e coluna em pé).
    if (getResources().getConfiguration().smallestScreenWidthDp >= 600) {
      setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
    }
    registerPlugin(PlayGamesPlugin.class);
    registerPlugin(GoogleSignInPlugin.class);
    registerPlugin(TelemetryPlugin.class);
    registerPlugin(ReviewPlugin.class);
    registerPlugin(LinksPlugin.class);
    registerPlugin(AppCheckPlugin.class);
    registerPlugin(BillingPlugin.class);
    registerPlugin(ClarityFunnelPlugin.class);
    registerPlugin(AdMediationPlugin.class);
    super.onCreate(savedInstanceState);
    // Tela de ponta a ponta também nos Android anteriores ao 15 (no 15+ já é obrigatório). Fica depois
    // do super: antes dele a janela nasce com o tema de abertura (barra de título e fundo da splash).
    // As áreas das barras do sistema chegam ao jogo pelo SystemBars do Capacitor.
    EdgeToEdge.enable(this);
    // A tela fica acesa enquanto o app está em primeiro plano; ao sair, volta ao normal.
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  }
}
