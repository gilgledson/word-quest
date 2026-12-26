import Capacitor
import StoreKit

/// Avaliação dentro do app (src/services/review.ts). A Apple decide se a janela aparece (no máximo 3
/// vezes por ano por pessoa, e nunca no TestFlight) e não diz se a pessoa avaliou.
@objc(ReviewPlugin)
class ReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ReviewPlugin"
    let jsName = "Review"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestReview", returnType: CAPPluginReturnPromise)
    ]

    @objc func requestReview(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let scene = self.bridge?.viewController?.view.window?.windowScene {
                if #available(iOS 16.0, *) {
                    AppStore.requestReview(in: scene)
                } else {
                    SKStoreReviewController.requestReview(in: scene)
                }
            }
            call.resolve()
        }
    }
}
