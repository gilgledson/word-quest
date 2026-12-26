import Capacitor
import FirebaseAppCheck
import FirebaseCore

/// Firebase App Check (src/services/appCheck.ts): prova ao Firebase que quem chama é o jogo
/// verdadeiro. O online roda no SDK web do Firebase, dentro da página, que não fala com a Apple; por
/// isso o token é gerado aqui (App Attest) e entregue ao JavaScript.
@objc(AppCheckPlugin)
class AppCheckPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AppCheckPlugin"
    let jsName = "AppCheck"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getToken", returnType: CAPPluginReturnPromise)
    ]

    /// Antes do `FirebaseApp.configure()`. O simulador não tem App Attest: usa o provedor de
    /// depuração, que só vale com o token dele cadastrado no console.
    static func install() {
        #if targetEnvironment(simulator)
        AppCheck.setAppCheckProviderFactory(AppCheckDebugProviderFactory())
        #else
        AppCheck.setAppCheckProviderFactory(AppAttestFactory())
        #endif
    }

    @objc func getToken(_ call: CAPPluginCall) {
        AppCheck.appCheck().token(forcingRefresh: false) { token, error in
            guard let token = token else {
                call.reject(error?.localizedDescription ?? "App Check falhou")
                return
            }
            call.resolve([
                "token": token.token,
                "expireTimeMillis": (token.expirationDate.timeIntervalSince1970 * 1000).rounded()
            ])
        }
    }
}

private class AppAttestFactory: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> AppCheckProvider? {
        AppAttestProvider(app: app)
    }
}
