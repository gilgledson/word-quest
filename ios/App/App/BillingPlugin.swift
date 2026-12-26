import Capacitor
import StoreKit

/// Compras pela App Store (StoreKit 2). Tem os mesmos métodos do `BillingPlugin.java`, para o jogo
/// usar um caminho só (src/services/billing.ts e premium.ts): `products` traz os preços, `buy` abre a
/// tela de pagamento e devolve a compra assinada pela Apple, o servidor confere, e só depois de o
/// jogo entregar a compra ela é encerrada (`consume` nas moedas, `acknowledge` no Plus). Compra paga
/// e não encerrada volta em `pending`.
///
/// Na App Store cada plano do Plus é um produto: `plus_mensal` e `plus_anual`. Para o jogo os dois são
/// o produto "plus", com o plano no `offerToken`, como na Play.
@objc(BillingPlugin)
class BillingPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "BillingPlugin"
    let jsName = "Billing"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "capabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "acknowledge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise)
    ]

    private static let plus = "plus"
    private static let plusPrefix = "plus_"
    private static let plans = ["anual", "mensal"]
    private var updates: Task<Void, Never>?

    /// Compras que chegam fora da tela de pagamento: aprovadas depois pelo responsável ou pelo banco,
    /// feitas em outro aparelho e renovações. A página confere e entrega (evento `purchase`).
    override func load() {
        updates = Task.detached { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let transaction) = result else { continue }
                if transaction.revocationDate != nil {
                    await transaction.finish()
                }
                self?.notifyListeners("purchase", data: ["productId": Self.gameId(transaction.productID)], retainUntilConsumed: true)
            }
        }
    }

    deinit {
        updates?.cancel()
    }

    @objc func capabilities(_ call: CAPPluginCall) {
        call.resolve(["subs": AppStore.canMakePayments])
    }

    @objc func products(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        let subs = (call.getArray("subs") ?? []).compactMap { $0 as? String }
        let planIds = subs.contains(Self.plus) ? Self.plans.map { Self.plusPrefix + $0 } : []
        Task {
            do {
                // Compras bloqueadas no Tempo de Uso: nada à venda.
                guard AppStore.canMakePayments else {
                    call.resolve(["products": [], "plans": []])
                    return
                }
                let found = try await Product.products(for: ids + planIds)
                var products: [[String: Any]] = []
                var plans: [[String: Any]] = []
                for product in found {
                    if let subscription = product.subscription {
                        plans.append(await Self.plan(product, subscription))
                    } else {
                        products.append(["id": product.id, "price": product.displayPrice])
                    }
                }
                call.resolve(["products": products, "plans": plans])
            } catch {
                call.reject(Self.code(error))
            }
        }
    }

    @objc func buy(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("id")
            return
        }
        let productId = id == Self.plus ? (call.getString("offerToken") ?? "") : id
        Task { @MainActor in
            do {
                guard let product = try await Product.products(for: [productId]).first else {
                    call.reject("appstore produto")
                    return
                }
                switch try await product.purchase() {
                case .success(let result):
                    // Assinatura que o próprio aparelho não reconhece: nem vai ao servidor.
                    guard case .verified(let transaction) = result else {
                        call.reject("appstore assinatura")
                        return
                    }
                    call.resolve(["purchase": await Self.describe(transaction, result.jwsRepresentation, finished: false)])
                case .userCancelled:
                    call.resolve(["cancelled": true, "reason": "user"])
                case .pending:
                    call.resolve(["cancelled": true, "reason": "pending"])
                @unknown default:
                    call.reject("appstore desconhecido")
                }
            } catch StoreKitError.userCancelled {
                call.resolve(["cancelled": true, "reason": "user"])
            } catch {
                call.reject(Self.code(error))
            }
        }
    }

    /// Moedas pagas e ainda não entregues, mais a assinatura que está valendo.
    @objc func pending(_ call: CAPPluginCall) {
        Task {
            var out: [[String: Any]] = []
            var active = Set<UInt64>()
            var unfinished: [(Transaction, String)] = []
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result {
                    unfinished.append((transaction, result.jwsRepresentation))
                }
            }
            let open = Set(unfinished.map { $0.0.id })
            for await result in Transaction.currentEntitlements {
                guard case .verified(let transaction) = result,
                      transaction.productType == .autoRenewable else { continue }
                active.insert(transaction.id)
                out.append(await Self.describe(
                    transaction, result.jwsRepresentation, finished: !open.contains(transaction.id)
                ))
            }
            for (transaction, jws) in unfinished {
                if transaction.productType == .consumable && transaction.revocationDate == nil {
                    out.append(await Self.describe(transaction, jws, finished: false))
                } else if !active.contains(transaction.id) {
                    // Período antigo da assinatura ou compra devolvida: não há o que entregar.
                    await transaction.finish()
                }
            }
            call.resolve(["purchases": out])
        }
    }

    @objc func consume(_ call: CAPPluginCall) {
        finish(call)
    }

    @objc func acknowledge(_ call: CAPPluginCall) {
        finish(call)
    }

    /// "Restaurar compras": busca de novo na conta Apple (pode pedir a senha dela).
    @objc func sync(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
                call.resolve()
            } catch StoreKitError.userCancelled {
                call.reject("cancelled", "cancelled")
            } catch {
                call.reject(Self.code(error))
            }
        }
    }

    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.reject("tela")
                return
            }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                call.resolve()
            } catch {
                call.reject(Self.code(error))
            }
        }
    }

    /// Encerra a compra que o jogo já entregou. O `token` é a compra assinada; o número dela está dentro.
    private func finish(_ call: CAPPluginCall) {
        guard let id = Self.transactionId(call.getString("token") ?? "") else {
            call.reject("token")
            return
        }
        Task {
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result, transaction.id == id {
                    await transaction.finish()
                }
            }
            call.resolve()
        }
    }

    private static func gameId(_ productId: String) -> String {
        productId.hasPrefix(plusPrefix) ? plus : productId
    }

    private static func describe(_ transaction: Transaction, _ jws: String, finished: Bool) async -> [String: Any] {
        var out: [String: Any] = [
            "productId": gameId(transaction.productID),
            "token": jws,
            "orderId": String(transaction.id),
            "acknowledged": finished
        ]
        if transaction.productType == .autoRenewable,
           let status = await transaction.subscriptionStatus,
           case .verified(let renewal) = status.renewalInfo {
            out["autoRenewing"] = renewal.willAutoRenew
        }
        return out
    }

    private static func plan(_ product: Product, _ subscription: Product.SubscriptionInfo) async -> [String: Any] {
        var out: [String: Any] = [
            "id": plus,
            "plan": String(product.id.dropFirst(plusPrefix.count)),
            "offerToken": product.id,
            "price": product.displayPrice,
            "micros": NSDecimalNumber(decimal: product.price * 1_000_000).int64Value,
            "period": iso(subscription.subscriptionPeriod)
        ]
        if let intro = subscription.introductoryOffer, intro.paymentMode == .freeTrial,
           await subscription.isEligibleForIntroOffer {
            out["trial"] = true
            out["trialPeriod"] = iso(intro.period)
        }
        return out
    }

    /// Período no formato da Play ("P1M", "P3D").
    private static func iso(_ period: Product.SubscriptionPeriod) -> String {
        let unit: String
        switch period.unit {
        case .day: unit = "D"
        case .week: unit = "W"
        case .month: unit = "M"
        case .year: unit = "Y"
        @unknown default: unit = "M"
        }
        return "P\(period.value)\(unit)"
    }

    private static func transactionId(_ jws: String) -> UInt64? {
        let parts = jws.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var body = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        body += String(repeating: "=", count: (4 - body.count % 4) % 4)
        guard let data = Data(base64Encoded: body),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = json["transactionId"] as? String else { return nil }
        return UInt64(id)
    }

    /// Código curto para a medição (o jogo guarda até 40 caracteres).
    private static func code(_ error: Error) -> String {
        if let error = error as? StoreKitError {
            switch error {
            case .networkError: return "appstore rede"
            case .notAvailableInStorefront: return "appstore pais"
            case .notEntitled: return "appstore permissao"
            default: return "appstore sistema"
            }
        }
        let e = error as NSError
        return "appstore \(e.domain.suffix(18)) \(e.code)"
    }
}
