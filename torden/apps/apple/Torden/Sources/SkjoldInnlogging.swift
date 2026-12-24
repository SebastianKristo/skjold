import AuthenticationServices
import CryptoKit
import Security
import SwiftUI
import UIKit

/* ---------------- «Logg inn med Skjold» ---------------- */
// iOS bruker en privat innloggingsøkt. Serveren gir en kortlivet
// engangskode til appen. Bare verifikatoren som ble laget her, kan bytte koden mot en Torden-økt.
@MainActor
final class SkjoldInnlogging: NSObject, ASWebAuthenticationPresentationContextProviding {
    private static let skjema = "skjoldtorden"
    private var sesjon: ASWebAuthenticationSession?

    private static func tilfeldig() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
            throw TordenFeil(melding: "Kunne ikke starte sikker innlogging.")
        }
        return base64url(Data(bytes))
    }

    private static func base64url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private func nettleser(_ url: URL) async throws -> URL {
        try await withCheckedThrowingContinuation { (fortsett: CheckedContinuation<URL, Error>) in
            let s = ASWebAuthenticationSession(url: url, callbackURLScheme: Self.skjema) { u, e in
                if let u { fortsett.resume(returning: u) }
                else if let e = e as? ASWebAuthenticationSessionError, e.code == .canceledLogin {
                    fortsett.resume(throwing: CancellationError())
                } else { fortsett.resume(throwing: TordenFeil(melding: "Kunne ikke fullføre innloggingen i nettleseren.")) }
            }
            s.presentationContextProvider = self
            #if os(iOS)
            s.prefersEphemeralWebBrowserSession = true
            #endif
            sesjon = s
            if !s.start() { fortsett.resume(throwing: TordenFeil(melding: "Kunne ikke åpne innloggingen.")) }
        }
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            let scene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
            if let window = scene?.windows.first(where: { $0.isKeyWindow }) ?? scene?.windows.first { return window }
            return ASPresentationAnchor()
        }
    }

    private func svar(_ url: URL, vert: String, state: String) throws -> [URLQueryItem] {
        guard url.scheme == Self.skjema, url.host == vert,
              let c = URLComponents(url: url, resolvingAgainstBaseURL: false),
              c.user == nil, c.password == nil, c.port == nil, c.fragment == nil,
              c.path.isEmpty, let q = c.queryItems,
              q.filter({ $0.name == "state" }).count == 1,
              q.first(where: { $0.name == "state" })?.value == state else {
            throw TordenFeil(melding: "Svaret passet ikke til innloggingen. Prøv igjen.")
        }
        return q
    }

    // Samme nøkkel og tjeneste som SecureStore i de andre appene.
    func domene(endre: Bool = false) async throws -> String {
        guard let gruppe = Bundle.main.object(forInfoDictionaryKey: "SkjoldDomeneGruppe") as? String else {
            throw TordenFeil(melding: "Mangler tilgang til delt nøkkelring.")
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
        guard gyldig(d) else { throw TordenFeil(melding: "Skriv et domene som eksempel.no.") }
        let verdi = [kSecValueData as String: Data(d.utf8)]
        let resultat = status == errSecItemNotFound ? SecItemAdd(q.merging(verdi) { _, ny in ny }.merging([kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { _, ny in ny } as CFDictionary, nil) : SecItemUpdate(q as CFDictionary, verdi as CFDictionary)
        guard resultat == errSecSuccess else { throw TordenFeil(melding: "Kunne ikke lagre domenet.") }
        return d
    }

    func finnServer(metode: String = "valg") async throws -> String {
        #if os(iOS)
        let metode = metode == "valg" || metode.isEmpty ? "passkey" : metode
        #endif
        let state = try Self.tilfeldig()
        let d = try await domene()
        let rute = ["qr": SkjoldPlassholder.ruteF3, "passord": SkjoldPlassholder.ruteF4, "reset": SkjoldPlassholder.ruteF7][metode] ?? SkjoldPlassholder.ruteF2
        guard !rute.isEmpty, var c = URLComponents(string: SkjoldPlassholder.cloudAdresse(d) + rute) else {
            throw TordenFeil(melding: "Dette innloggingsvalget er ikke klart hos Skjold ennå.")
        }
        c.queryItems = [URLQueryItem(name: "login_hint", value: metode), URLQueryItem(name: "tjeneste", value: SkjoldPlassholder.tjenestenavn),
                        URLQueryItem(name: "redirect_uri", value: Self.skjema + "://finn"),
                        URLQueryItem(name: "state", value: state)]
        let q = try svar(await nettleser(c.url!), vert: "finn", state: state)
        if q.first(where: { $0.name == "error" })?.value == "avbrutt" { throw CancellationError() }
        if q.contains(where: { $0.name == "error" }) {
            throw TordenFeil(melding: "Fant ingen tilgjengelig Torden-server i Skjold Cloud. Du kan bruke Torden uten server eller skrive inn adressen selv.")
        }
        guard q.filter({ $0.name == "server" }).count == 1,
              let adresse = q.first(where: { $0.name == "server" })?.value,
              let url = URLComponents(string: adresse), url.scheme == "https",
              url.host?.isEmpty == false, url.user == nil, url.password == nil,
              url.query == nil, url.fragment == nil, ["", "/"].contains(url.path) else {
            throw TordenFeil(melding: "Fikk en ugyldig serveradresse fra Skjold Cloud.")
        }
        return TordenAPI.rydd(adresse)
    }

    func loggInn(_ store: TordenStore, metode: String = "") async throws {
        guard store.oppstart?.skjoldApp == true else {
            throw TordenFeil(melding: "Oppdater Torden-serveren for å bruke felles Skjold-innlogging. Du kan fortsatt bruke passord eller Torden uten server.")
        }
        let state = try Self.tilfeldig(), verifier = try Self.tilfeldig()
        let challenge = Self.base64url(Data(SHA256.hash(data: Data(verifier.utf8))))
        #if os(iOS)
        let passkey = ["", "valg", "passkey"].contains(metode)
        #else
        let passkey = metode == "passkey"
        #endif
        let start = try TordenAPI.url("/api/auth/skjold/start", [
            "passkey": passkey ? "1" : "0",
            "client": "torden", "redirect": Self.skjema + "://auth", "state": state,
            "cc": challenge, "cc_method": "S256", "metode": metode
        ])
        let adresse = Konto.adresse
        let q = try svar(await nettleser(start), vert: "auth", state: state)
        guard Konto.adresse == adresse else { throw CancellationError() }
        if let feil = q.first(where: { $0.name == "error" })?.value {
            if feil == "avbrutt" { throw CancellationError() }
            throw TordenFeil(melding: feil == "ingen_tilgang" ? "Kontoen har ikke tilgang til Torden-serveren." : "Fikk ikke svar fra Skjold Cloud. Prøv igjen.")
        }
        guard q.filter({ $0.name == "code" }).count == 1,
              let code = q.first(where: { $0.name == "code" })?.value, !code.isEmpty else {
            throw TordenFeil(melding: "Fikk ingen innloggingskode.")
        }
        try await store.skjoldFullfort(code: code, verifier: verifier)
    }
}
