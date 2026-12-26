import Capacitor

/// Links do site que abrem o jogo (src/services/links.ts): `https://wordquest.com.br/c/CODIGO` leva
/// direto à sala do amigo. O iPhone só entrega esses links ao app com o arquivo
/// `site/.well-known/apple-app-site-association` no ar.
@objc(LinksPlugin)
class LinksPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LinksPlugin"
    let jsName = "Links"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "launchUrl", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "installReferrer", returnType: CAPPluginReturnPromise)
    ]

    /// O link que abriu o app (guardado pelo SceneDelegate antes de a página existir).
    static var launch: URL?
    private static let opened = Notification.Name("WordQuestLinkOpened")

    /// Link tocado com o app já aberto.
    static func open(_ url: URL) {
        NotificationCenter.default.post(name: opened, object: url)
    }

    override func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(linkOpened(_:)), name: LinksPlugin.opened, object: nil)
    }

    @objc private func linkOpened(_ note: Notification) {
        guard let url = note.object as? URL else { return }
        notifyListeners("link", data: ["url": url.absoluteString], retainUntilConsumed: true)
    }

    @objc func launchUrl(_ call: CAPPluginCall) {
        // Vale uma vez: recarregar a página não repete a navegação.
        let url = LinksPlugin.launch
        LinksPlugin.launch = nil
        call.resolve(url.map { ["url": $0.absoluteString] } ?? [:])
    }

    /// A App Store não repassa o convite na instalação, como a Play faz.
    @objc func installReferrer(_ call: CAPPluginCall) {
        call.resolve([:])
    }
}
