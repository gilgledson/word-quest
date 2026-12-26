import Capacitor

/// A tela do jogo: a do Capacitor mais os recursos próprios do WordQuest (os do Android ficam em
/// `MainActivity.java`).
class GameViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TelemetryPlugin())
        bridge?.registerPluginInstance(AppCheckPlugin())
        bridge?.registerPluginInstance(LinksPlugin())
        bridge?.registerPluginInstance(ReviewPlugin())
        bridge?.registerPluginInstance(SignInPlugin())
        bridge?.registerPluginInstance(BillingPlugin())
    }
}
