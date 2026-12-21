// MARK: SkjoldDomene
import Security

@objc(SkjoldBridge)
final class SkjoldBridge: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(SkjoldDomene())
    }
}

private struct Domenefeil: LocalizedError {
    let melding: String
    var errorDescription: String? { melding }
}

@objc(SkjoldDomene)
final class SkjoldDomene: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SkjoldDomene"
    let jsName = "SkjoldDomene"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "velg", returnType: CAPPluginReturnPromise)]

    @objc func velg(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard self.bridge?.webView?.url?.scheme == "capacitor" else {
                call.reject("Åpne appen for å velge installasjon.")
                return
            }
            do {
                let navn = try await self.domene(endre: call.getBool("endre") ?? false)
                call.resolve(["domene": navn])
            } catch is CancellationError { call.reject("Avbrutt") }
            catch { call.reject(error.localizedDescription) }
        }
    }

    @MainActor
    func domene(endre: Bool = false) async throws -> String {
        guard let gruppe = Bundle.main.object(forInfoDictionaryKey: "SkjoldDomeneGruppe") as? String else {
            throw Domenefeil(melding: "Mangler tilgang til delt nøkkelring.")
        }
        let id = Data("skjold.installasjon.v1".utf8)
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccessGroup as String: gruppe, kSecAttrService as String: "app:no-auth",
            kSecAttrAccount as String: id, kSecAttrGeneric as String: id]
        var funn: CFTypeRef?
        let status = SecItemCopyMatching(q.merging([kSecReturnData as String: true]) { _, ny in ny } as CFDictionary, &funn)
        let gammel = (funn as? Data).flatMap { String(data: $0, encoding: .utf8) } ?? ""
        func gyldig(_ d: String) -> Bool {
            d.count <= 248 && d.range(of: #"^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"#, options: .regularExpression) != nil
        }
        if !endre && gyldig(gammel) { return gammel }
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive }),
              var vert = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController else { throw CancellationError() }
        while let neste = vert.presentedViewController { vert = neste }
        let d: String = try await withCheckedThrowingContinuation { svar in
            let valg = UIAlertController(title: "Ditt Skjold-domene", message: "Skriv hoveddomenet uten hjem. Det brukes i Skjold-appene på enheten.", preferredStyle: .alert)
            valg.addTextField { felt in
                felt.keyboardType = .URL
                felt.placeholder = "eksempel.no"
                felt.text = gammel
            }
            valg.addAction(UIAlertAction(title: "Avbryt", style: .cancel) { _ in svar.resume(throwing: CancellationError()) })
            valg.addAction(UIAlertAction(title: "Lagre", style: .default) { [weak valg] _ in
                svar.resume(returning: valg?.textFields?.first?.text?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? "")
            })
            vert.present(valg, animated: true)
        }
        guard gyldig(d) else { throw Domenefeil(melding: "Skriv et domene som eksempel.no.") }
        let verdi: [String: Any] = [kSecValueData as String: Data(d.utf8)]
        let resultat = status == errSecItemNotFound ? SecItemAdd(q.merging(verdi) { _, ny in ny }.merging([kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { _, ny in ny } as CFDictionary, nil) : SecItemUpdate(q as CFDictionary, verdi as CFDictionary)
        guard resultat == errSecSuccess else { throw Domenefeil(melding: "Kunne ikke lagre domenet.") }
        return d
    }
}
