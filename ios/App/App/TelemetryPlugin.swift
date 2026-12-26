import Capacitor
import FirebaseAnalytics
import FirebaseCrashlytics

/// Medição de uso e relatório de falhas (src/services/telemetry.ts), com o mesmo contrato do
/// `TelemetryPlugin` do Android. O jogo é uma página dentro do app: os eventos e os erros de
/// JavaScript chegam por aqui ao Firebase Analytics e ao Crashlytics.
@objc(TelemetryPlugin)
class TelemetryPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TelemetryPlugin"
    let jsName = "Telemetry"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isRobot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "logEvent", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recordError", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setUserProperty", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setContext", returnType: CAPPluginReturnPromise)
    ]

    /// Simulador é nosso: só mede quando pedimos (`-FIRDebugEnabled`), para não contar como jogador.
    static func configure() {
        #if targetEnvironment(simulator)
        let on = ProcessInfo.processInfo.arguments.contains("-FIRDebugEnabled")
        #else
        let on = true
        #endif
        Analytics.setAnalyticsCollectionEnabled(on)
        Crashlytics.crashlytics().setCrashlyticsCollectionEnabled(on)
    }

    /// Os robôs de teste da Play não existem aqui.
    @objc func isRobot(_ call: CAPPluginCall) {
        call.resolve(["robot": false])
    }

    @objc func logEvent(_ call: CAPPluginCall) {
        if let name = call.getString("name") {
            var params: [String: Any] = [:]
            for (key, value) in call.getObject("params") ?? [:] {
                if let number = value as? NSNumber {
                    params[key] = number
                } else {
                    params[key] = String(describing: value)
                }
            }
            Analytics.logEvent(name, parameters: params)
        }
        call.resolve()
    }

    /// Erro de JavaScript que o jogo capturou: vai ao Crashlytics como falha não fatal.
    @objc func recordError(_ call: CAPPluginCall) {
        let message = call.getString("message") ?? "Erro de JavaScript"
        let stack = call.getString("stack") ?? ""
        let crashlytics = Crashlytics.crashlytics()
        if !stack.isEmpty { crashlytics.log(stack) }
        // O Crashlytics junta os erros pelo nome: o texto antes do 1º ":" (ex.: "TypeError").
        let name = message.components(separatedBy: ":").first ?? "Erro de JavaScript"
        crashlytics.record(exceptionModel: ExceptionModel(name: name, reason: message))
        call.resolve()
    }

    @objc func setUserProperty(_ call: CAPPluginCall) {
        if let name = call.getString("name") {
            Analytics.setUserProperty(call.getString("value"), forName: name)
        }
        call.resolve()
    }

    /// Anotação de contexto (a tela atual, por exemplo) que acompanha o próximo relatório de falha.
    @objc func setContext(_ call: CAPPluginCall) {
        if let key = call.getString("key") {
            Crashlytics.crashlytics().setCustomValue(call.getString("value") ?? "", forKey: key)
        }
        call.resolve()
    }
}
