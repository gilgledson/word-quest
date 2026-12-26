import AuthenticationServices
import Capacitor
import CryptoKit
import FirebaseCore
import GoogleSignIn

/// "Entrar com Google" e "Entrar com a Apple" no iPhone (src/services/googleAccount.ts). Cada método
/// só devolve a prova de identidade (ID token); quem a confere e liga à conta do jogador é o Firebase,
/// na página. O da Apple leva um nonce novo por tentativa, para um token antigo não valer de novo.
@objc(SignInPlugin)
class SignInPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SignInPlugin"
    let jsName = "SignIn"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "google", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "apple", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise)
    ]

    private var appleCall: CAPPluginCall?
    private var appleNonce = ""

    @objc func google(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController,
                  let clientID = FirebaseApp.app()?.options.clientID else {
                call.reject("Google indisponível", "unavailable")
                return
            }
            GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientID)
            GIDSignIn.sharedInstance.signIn(withPresenting: screen) { result, error in
                if let error = error as NSError? {
                    let cancelled = error.domain == kGIDSignInErrorDomain
                        && error.code == GIDSignInError.canceled.rawValue
                    call.reject(error.localizedDescription, cancelled ? "cancelled" : Self.code(error, "google"))
                    return
                }
                guard let token = result?.user.idToken?.tokenString else {
                    call.reject("sem token", "google-no-token")
                    return
                }
                call.resolve(["idToken": token])
            }
        }
    }

    @objc func apple(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.appleCall == nil else {
                call.reject("já aberto", "cancelled")
                return
            }
            self.appleCall = call
            self.appleNonce = Self.newNonce()
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.email]
            request.nonce = Self.sha256(self.appleNonce)
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    @objc func signOut(_ call: CAPPluginCall) {
        GIDSignIn.sharedInstance.signOut()
        call.resolve()
    }

    /// Sem rede vira "offline" (o jogo tem um aviso próprio); o resto leva o número do erro.
    private static func code(_ error: NSError, _ prefix: String) -> String {
        var next: NSError? = error
        while let e = next {
            if e.domain == NSURLErrorDomain { return "offline" }
            next = e.userInfo[NSUnderlyingErrorKey] as? NSError
        }
        return "\(prefix)\(error.code)"
    }

    private static func newNonce() -> String {
        SymmetricKey(size: .bits256).withUnsafeBytes { hex($0) }
    }

    private static func sha256(_ text: String) -> String {
        hex(SHA256.hash(data: Data(text.utf8)))
    }

    private static func hex<S: Sequence>(_ bytes: S) -> String where S.Element == UInt8 {
        bytes.map { String(format: "%02x", $0) }.joined()
    }
}

extension SignInPlugin: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    func authorizationController(
        controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization
    ) {
        let call = appleCall
        appleCall = nil
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken, let token = String(data: data, encoding: .utf8) else {
            call?.reject("sem token", "apple-no-token")
            return
        }
        var out: [String: Any] = ["idToken": token, "rawNonce": appleNonce]
        // Vale uma vez e por 5 minutos; só a exclusão da conta usa (para cancelar o acesso na Apple).
        if let code = credential.authorizationCode {
            out["code"] = String(data: code, encoding: .utf8)
        }
        call?.resolve(out)
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let call = appleCall
        appleCall = nil
        let e = error as NSError
        let cancelled = e.domain == ASAuthorizationError.errorDomain
            && e.code == ASAuthorizationError.canceled.rawValue
        call?.reject(e.localizedDescription, cancelled ? "cancelled" : Self.code(e, "apple"))
    }
}
