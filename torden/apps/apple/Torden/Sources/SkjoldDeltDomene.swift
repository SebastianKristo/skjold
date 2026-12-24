import Foundation
import Security

/* ---------------- Skjold-domenet som deles mellom Skjold-appene ----------------
   Samme oppføring i den delte nøkkelringen som SkjoldInnlogging.domene() bruker (skjold.installasjon.v1). Bare domenet
   deles, aldri tilgang, økter eller passord. Ingenting herfra logges. */

enum SkjoldDeltDomene {
    /// Der StudioIntro husker adressen til Skjold OS.
    static let osNokkel = "studio.cloud.Torden"

    private static func sporring() -> [String: Any]? {
        guard let gruppe = Bundle.main.object(forInfoDictionaryKey: "SkjoldDomeneGruppe") as? String else { return nil }
        let id = Data("skjold.installasjon.v1".utf8)
        return [kSecClass as String: kSecClassGenericPassword,
                kSecAttrAccessGroup as String: gruppe, kSecAttrService as String: "app:no-auth",
                kSecAttrAccount as String: id, kSecAttrGeneric as String: id]
    }

    static func gyldig(_ d: String) -> Bool {
        d.count <= 248 && d.range(of: #"^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"#, options: .regularExpression) != nil
    }

    /// Domenet en Skjold-app på enheten har lagret, eller tomt.
    static func les() -> String {
        guard var q = sporring() else { return "" }
        q[kSecReturnData as String] = true
        var funn: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &funn) == errSecSuccess,
              let data = funn as? Data, let d = String(data: data, encoding: .utf8), gyldig(d) else { return "" }
        return d
    }

    /// Lagrer domenet for alle Skjold-appene. Bare rene domenenavn; en IP-adresse eller en port blir i appen.
    static func lagre(_ domene: String) {
        let d = domene.lowercased()
        guard gyldig(d), let q = sporring() else { return }
        let verdi: [String: Any] = [kSecValueData as String: Data(d.utf8)]
        if SecItemUpdate(q as CFDictionary, verdi as CFDictionary) == errSecItemNotFound {
            var ny = q
            ny[kSecValueData as String] = Data(d.utf8)
            ny[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            SecItemAdd(ny as CFDictionary, nil)
        }
    }

    /// F9: trekker tilgangen fra paringen tilbake hos Skjold OS. Svaret avgjør ingenting; appen sletter lokalt uansett.
    static func trekkTilbake(tilgang: String) async {
        guard tilgang.hasPrefix("skm_"), !SkjoldPlassholder.ruteF9.isEmpty,
              let lagret = UserDefaults.standard.string(forKey: osNokkel),
              let os = URL(string: lagret), os.scheme == "https" else { return }
        let oppsett = URLSessionConfiguration.ephemeral
        oppsett.httpCookieStorage = nil
        oppsett.httpShouldSetCookies = false
        let okt = URLSession(configuration: oppsett)
        defer { okt.invalidateAndCancel() }
        var r = URLRequest(url: os.appendingPathComponent(SkjoldPlassholder.ruteF9), timeoutInterval: 8)
        r.httpMethod = "DELETE"
        r.setValue("Bearer " + tilgang, forHTTPHeaderField: "Authorization")
        _ = try? await okt.data(for: r)
    }
}
